import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { adminDb } from "@/lib/firebase-admin";
import { ApiError, apiError, authenticate, documentId, requestBody } from "@/lib/room-server";
import { legalUrls } from "@/lib/legal-links";

export async function POST(req) {
  console.log("💳 POST request received at /api/google-wallet");

  try {
    const actor = await authenticate(req);
    const { ticket } = await requestBody(req);
    const id = documentId(ticket?.id);

    // 2. Fetch the REAL ticket from the database to prevent spoofing
    const ticketDoc = await adminDb.collection("tickets").doc(id).get();
    
    if (!ticketDoc.exists) {
      return NextResponse.json({ error: 'Ticket not found' }, { status: 404 });
    }

    const ticketData = ticketDoc.data();

    // 3. Verify ownership (or allow if the user is an admin)
    const isOwner = ticketData.userId === actor.uid;
    const isAdmin = actor.role === 'admin' || actor.role === 'superadmin';

    if (!isOwner && !isAdmin) {
      console.error(`❌ Forbidden: User ${actor.uid} attempted to add ticket owned by ${ticketData.userId} to wallet`);
      return NextResponse.json({ error: 'Forbidden: You do not own this ticket' }, { status: 403 });
    }

    if (!["active", "used"].includes(ticketData.status)) throw new ApiError("paymentRequired", 409);

    const ISSUER_EMAIL = process.env.GOOGLE_CLIENT_EMAIL; 
    const ISSUER_ID = process.env.GOOGLE_ISSUER_ID;
    const CLASS_ID = process.env.GOOGLE_CLASS_ID;
    let PRIVATE_KEY = process.env.GOOGLE_PRIVATE_KEY;

    if (!PRIVATE_KEY || !ISSUER_EMAIL || !ISSUER_ID || !CLASS_ID) {
      throw new Error("Missing Google Wallet environment variables.");
    }

    // Fix Vercel's environment variable formatting
    PRIVATE_KEY = PRIVATE_KEY.replace(/^"|"$/g, '').replace(/\\n/g, '\n');

    // Clean the ticket ID using VERIFIED ticket data
    const cleanTicketID = ticketData.ticketID.replace(/[^a-zA-Z0-9]/g, '');
    
    // THE FIX: Append Date.now() so Google NEVER caches a failed attempt
    const objectId = `${ISSUER_ID}.${cleanTicketID}-${Date.now()}`;
    
    const legal = legalUrls("en");

    // Use REAL DATABASE DATA (ticketData) for the pass, NOT the client's payload
    const passObject = {
      id: objectId,
      classId: `${ISSUER_ID}.${CLASS_ID}`,
      state: "ACTIVE",
      hexBackgroundColor: ticketData.passType.includes("Full") ? "#e11d48" : "#4f46e5",
      barcode: {
        type: "QR_CODE",
        value: ticketData.ticketID,
        alternateText: ticketData.ticketID,
        renderEncoding: "UTF_8"
      },
      ticketHolderName: ticketData.userName,
      ticketType: {
        defaultValue: { language: "en", value: ticketData.passType }
      },
      // Shown on the back of the pass, so whoever holds it can reach the terms.
      linksModuleData: {
        uris: [
          { uri: legal.terms, description: "Terms & Conditions", id: "terms" },
          { uri: legal.privacy, description: "Privacy Policy", id: "privacy" }
        ]
      }
    };

    const claims = {
      iss: ISSUER_EMAIL,
      aud: "google",
      typ: "savetowallet",
      origins: [],
      payload: {
        eventTicketObjects: [passObject]
      }
    };

    const jwtToken = jwt.sign(claims, PRIVATE_KEY, { algorithm: "RS256" });
    const saveUrl = `https://pay.google.com/gp/v/save/${jwtToken}`;

    return NextResponse.json({ url: saveUrl });

  } catch (error) {
    console.error("❌ Google Wallet Error:", error.message);
    return apiError(error, req);
  }
}