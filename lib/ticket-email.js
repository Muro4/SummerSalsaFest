// Which TicketModal message explains a failed POST /api/send-ticket, by its error code.
const SEND_ERRORS = {
  recipientLimit: "errRecipientLimit",
  emailQuota: "errEmailQuota",
  rateLimited: "errSendCooldown",
};

export const sendErrorKey = code => SEND_ERRORS[code] || "errSendMsg";
