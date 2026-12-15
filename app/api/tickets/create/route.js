import { NextResponse } from "next/server";
import { adminDb } from "@/lib/firebase-admin";
import { calculateFinalPrice, isSalesOpen } from "@/lib/pricing";
import { getActiveFestivalYear, generateTicketID } from "@/lib/utils";
import { ApiError, apiError, authenticate, documentId, draftKey, requireRoom, requestBody } from "@/lib/room-server";
import { GENDERS, STAY_NIGHTS, canBookRooms, promoterStayPrice, occupantFor, roomOpenTo, roomState, roomUpdate } from "@/lib/rooms";
import { isEmail, isOptionalEmail } from "@/lib/validation";
import { deleteAt } from "@/lib/retention";
import { verifyAppCheck } from "@/lib/app-check-server";
import { LIMITED_STATUSES, PASS_TYPES, PUBLIC_PASSES, PURCHASE_LIMIT, commissionFor } from "@/lib/passes";


export async function POST(req) {
  try {
    // Any signed-in account can create passes, so scripted accounts are kept out with App Check.
    await verifyAppCheck(req, "/api/tickets/create");
    const actor = await authenticate(req);

    const { tickets, isPromoterRegistration } = await requestBody(req);
    const staff = ["promoter", "superadmin"].includes(actor.role);
    if (isPromoterRegistration && !staff) throw new ApiError("forbidden", 403);
    const registration = !!isPromoterRegistration && staff;
    if (!Array.isArray(tickets) || !tickets.length || tickets.length > (staff ? 100 : PURCHASE_LIMIT)) throw new ApiError("invalidInput");
    const year = getActiveFestivalYear();
    const seenDrafts = new Set();
    const prepared = tickets.map(ticket => {
      if (!ticket || typeof ticket.userName !== "string" || ticket.userName.trim().length < 2 || ticket.userName.length > 150 ||
          !/^[\p{L}\s\-']+$/u.test(ticket.userName) || !(staff ? PASS_TYPES : PUBLIC_PASSES).includes(ticket.passType) ||
          !GENDERS.includes(ticket.gender || "unspecified") || !isOptionalEmail(ticket.attendeeEmail) ||
          (registration && !isEmail(ticket.attendeeEmail))) throw new ApiError("invalidInput");
      if ((ticket.roomId || (ticket.accommodation && ticket.accommodation !== "None")) && !registration) throw new ApiError("forbidden", 403);
      if ((ticket.roomId || (ticket.accommodation && ticket.accommodation !== "None")) && !canBookRooms(actor)) throw new ApiError("noAccommodationAccess", 403);
      if (ticket.accommodation && ticket.accommodation !== "None" && !ticket.roomId) throw new ApiError("assignmentMismatch", 409);
      const draftId = registration ? documentId(ticket.draftId) : null;
      if (draftId && seenDrafts.has(draftId)) throw new ApiError("invalidInput");
      if (draftId) seenDrafts.add(draftId);
      const key = draftId ? draftKey(actor.uid, draftId) : null;
      return {
        input: ticket, draftId,
        roomId: ticket.roomId ? documentId(ticket.roomId) : null,
        draftRef: key ? adminDb.collection("room_drafts").doc(key) : null,
        ticketRef: key ? adminDb.collection("tickets").doc(`draft_${key}`) : adminDb.collection("tickets").doc(),
      };
    });

    const result = await adminDb.runTransaction(async tx => {
      const settings = await tx.get(adminDb.collection("settings").doc("system"));
      if (!registration && (settings.data()?.salesEnabled === false || !isSalesOpen())) {
        throw new ApiError("salesPaused", 403);
      }

      const drafts = registration ? await tx.getAll(...prepared.map(item => item.draftRef)) : [];
      const existingTickets = await tx.getAll(...prepared.map(item => item.ticketRef));
      if (existingTickets.every(s => s.exists)) return existingTickets.map(s => ({ ...s.data(), id: s.id }));
      if (existingTickets.some(s => s.exists) || drafts.some(s => s.data()?.state === "finalized")) throw new ApiError("alreadyFinalized", 409);

      let guard;
      if (!staff) {
        guard = adminDb.collection("ticket_purchase_guards").doc(`${actor.uid}_${year}`);
        await tx.get(guard);

        // Passes in the cart count too; otherwise repeated small orders could be paid in one checkout.
        // Abandoned carts are freed when the Stripe session expires, the sweep runs, or the user empties the cart.
        const owned = await tx.get(
          adminDb.collection("tickets")
            .where("userId", "==", actor.uid)
            .where("festivalYear", "==", year)
            .where("status", "in", LIMITED_STATUSES)
        );
        if (owned.size + tickets.length > PURCHASE_LIMIT) throw new ApiError("purchaseLimit", 403);
      }

      const roomIds = [...new Set(prepared.map(item => item.roomId).filter(Boolean))];
      const roomSnapshots = roomIds.length ? await tx.getAll(...roomIds.map(id => adminDb.collection("rooms").doc(id))) : [];
      const states = new Map(roomSnapshots.map(snapshot => {
        const room = requireRoom(snapshot);
        return [snapshot.id, { ref: snapshot.ref, room }];
      }));

      const codes = new Set();
      for (const item of prepared) {
        let code;
        let unique = false;
        for (let attempt = 0; attempt < 20 && !unique; attempt++) {
          code = generateTicketID();
          if (codes.has(code)) continue;
          const ref = adminDb.collection("ticket_codes").doc(code);
          if (!(await tx.get(ref)).exists) { unique = true; item.codeRef = ref; }
        }
        if (!unique) throw new ApiError("serverError", 503);
        item.code = code;
        codes.add(code);
      }

      const now = Date.now();
      const timestamp = new Date(now).toISOString();
      for (const entry of states.values()) entry.state = roomState(entry.room, now);

      const documents = prepared.map((item, index) => {
        const input = item.input;
        const draft = drafts[index]?.data();
        const entry = item.roomId ? states.get(item.roomId) : null;
        if (entry) {
          if (!roomOpenTo(entry.room, actor.uid)) throw new ApiError("roomBlocked", 409);
          const lock = entry.state.locks.find(l => l.ownerId === actor.uid && l.draftId === item.draftId);
          if (!lock || draft?.state !== "held" || draft.roomId !== item.roomId || draft.expiresAt <= now) throw new ApiError("lockExpired", 409);
          if (entry.state.occupants.length + entry.state.locks.length > entry.room.capacity) throw new ApiError("roomFull", 409);
          entry.state.locks = entry.state.locks.filter(l => l !== lock);
        } else if (draft?.state === "held") {
          throw new ApiError("assignmentMismatch", 409);
        }

        // Centralized pricing calculation
        const price = calculateFinalPrice(input.passType, !registration);
        const status = price === 0 || registration ? "active" : "pending";

        const commission = registration ? commissionFor(input.passType) : 0;

        const ticket = {
          userId: actor.uid,
          userName: input.userName.trim().toUpperCase(),
          guestEmail: registration ? (input.attendeeEmail || "").trim().toLowerCase() : (actor.email || ""),
          isGuest: false,
          passType: input.passType,
          price,
          commission,
          accommodation: entry?.room.hotelId || "None",
          roomId: item.roomId,
          // Promoters pay the promoter rate; the hotel rate stays internal to admins.
          accommodationPrice: entry ? promoterStayPrice(entry.room) : 0,
          days: entry ? STAY_NIGHTS : 0,
          gender: input.gender || "unspecified",
          promoterId: registration ? actor.uid : null,
          promoterName: registration ? actor.name : null,
          draftId: item.draftId,
          status,
          festivalYear: year,
          purchaseDate: timestamp,
          paymentConfirmedAt: status === "active" ? timestamp : null,
          emailSentCount: 0,
          ticketID: item.code,
        };

        if (entry) entry.state.occupants.push(occupantFor(item.ticketRef.id, ticket));
        return ticket;
      });

      for (const { ref, room, state } of states.values()) tx.update(ref, roomUpdate(room, state));
      prepared.forEach((item, index) => {
        tx.create(item.ticketRef, documents[index]);
        tx.create(item.codeRef, { ticketId: item.ticketRef.id });
        if (item.draftRef) {
          tx.set(item.draftRef, {
            ownerId: actor.uid,
            draftId: item.draftId,
            state: "finalized",
            roomId: item.roomId,
            ticketId: item.ticketRef.id,
            expiresAt: null,
            updatedAt: now,
            // The ticket document (draft_<key>) already prevents a duplicate registration after this is gone.
            deleteAt: deleteAt("roomDraft", now),
          });
        }
      });
      if (guard) tx.set(guard, { updatedAt: now, deleteAt: deleteAt("purchaseGuard", now) });
      return prepared.map((item, index) => ({ ...documents[index], id: item.ticketRef.id }));
    });

    return NextResponse.json({ success: true, tickets: result });
  } catch (error) {
    return apiError(error, req);
  }
}