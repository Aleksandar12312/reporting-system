/**
 * Every event a note recycler can report (generic recycler event list, codes 176–250), with its category
 * and a short description. Copied from the backend (recycler/RecyclerEvent.java, the same rows as the
 * event_source table) for the Help page; no request needs it. Keep it equal to the backend list.
 */
export type EventCategory = 'FAULT' | 'WARNING' | 'STATUS' | 'OPERATION' | 'COMMAND';

export interface EventInfo {
  code: number;
  /** The text stored in event.source and shown in the event lists. */
  source: string;
  category: EventCategory;
  description: string;
}

/** Categories in the order the Help page shows them, with what they mean. */
export const EVENT_CATEGORIES: { id: EventCategory; label: string; meaning: string }[] = [
  { id: 'FAULT', label: 'Faults', meaning: 'Something went wrong. Only these count as faults (tier, fault kinds) and as part problems.' },
  { id: 'WARNING', label: 'Warnings', meaning: 'Needs attention, but is not a fault (e.g. cashbox full or removed).' },
  { id: 'OPERATION', label: 'Normal work', meaning: 'What the machine does every day: reading, storing, paying out, floating, emptying. Some of them are counted as the work of a part.' },
  { id: 'STATUS', label: 'Status changes', meaning: 'The machine starts, restarts, is enabled or disabled, a part is attached.' },
  { id: 'COMMAND', label: 'Command replies', meaning: 'Technical answers of the machine to commands from the host computer.' },
];

export const EVENTS: EventInfo[] = [
  { code: 176, source: "JAM_RECOVERY", category: 'WARNING', description: "The unit is recovering from a jam" },
  { code: 177, source: "ERROR_DURING_PAYOUT", category: 'FAULT', description: "An error stopped a payout" },
  { code: 179, source: "SMART_EMPTYING", category: 'OPERATION', description: "Smart emptying of the payout to the cashbox is running" },
  { code: 180, source: "SMART_EMPTIED", category: 'OPERATION', description: "Smart emptying finished" },
  { code: 181, source: "CHANNEL_DISABLE", category: 'STATUS', description: "All note channels are disabled by the host" },
  { code: 182, source: "INITIALISING", category: 'STATUS', description: "The unit is starting up" },
  { code: 183, source: "COIN_MECH_ERROR", category: 'FAULT', description: "Coin mechanism error (coin devices only)" },
  { code: 194, source: "EMPTYING", category: 'OPERATION', description: "Emptying of the payout to the cashbox is running" },
  { code: 195, source: "EMPTIED", category: 'OPERATION', description: "Emptying finished" },
  { code: 196, source: "COIN_MECH_JAMMED", category: 'FAULT', description: "Coin mechanism jammed (coin devices only)" },
  { code: 197, source: "COIN_MECH_RETURN_PRESSED", category: 'OPERATION', description: "Coin return button pressed (coin devices only)" },
  { code: 198, source: "PAYOUT_OUT_OF_SERVICE", category: 'FAULT', description: "The payout (recycler) part is out of service" },
  { code: 199, source: "NOTE_FLOAT_REMOVED", category: 'WARNING', description: "The note float (recycler module) was removed" },
  { code: 200, source: "NOTE_FLOAT_ATTACHED", category: 'STATUS', description: "The note float (recycler module) was attached" },
  { code: 201, source: "NOTE_TRANSFERED_TO_STACKER", category: 'OPERATION', description: "A note was moved from the payout to the cashbox" },
  { code: 202, source: "NOTE_PAID_INTO_STACKER_AT_POWER-UP", category: 'STATUS', description: "A note found in the path at power-up went to the cashbox" },
  { code: 203, source: "NOTE_PAID_INTO_STORE_AT_POWER-UP", category: 'STATUS', description: "A note found in the path at power-up went to the payout store" },
  { code: 204, source: "NOTE_STACKING", category: 'OPERATION', description: "A note is being moved to its storage" },
  { code: 205, source: "NOTE_DISPENSED_AT_POWER-UP", category: 'STATUS', description: "A note found in the path at power-up was given back" },
  { code: 206, source: "NOTE_HELD_IN_BEZEL", category: 'WARNING', description: "A paid-out note waits in the bezel for the customer" },
  { code: 209, source: "BAR_CODE_TICKET_ACKNOWLEDGE", category: 'OPERATION', description: "A bar code ticket was accepted (ticket devices only)" },
  { code: 210, source: "DISPENSED", category: 'OPERATION', description: "A payout finished" },
  { code: 213, source: "JAMMED", category: 'FAULT', description: "A note is jammed" },
  { code: 214, source: "HALTED", category: 'OPERATION', description: "A payout was stopped by the host" },
  { code: 215, source: "FLOATING", category: 'OPERATION', description: "Floating (moving notes to reach a target level) is running" },
  { code: 216, source: "FLOATED", category: 'OPERATION', description: "Floating finished" },
  { code: 217, source: "TIME_OUT", category: 'FAULT', description: "A payout timed out (a note could not be found)" },
  { code: 218, source: "DISPENSING", category: 'OPERATION', description: "A payout is running" },
  { code: 219, source: "NOTE_STORED_IN_PAYOUT", category: 'OPERATION', description: "An accepted note was stored for recycling" },
  { code: 220, source: "INCOMPLETE_PAYOUT", category: 'FAULT', description: "A payout ended with less money than requested" },
  { code: 221, source: "INCOMPLETE_FLOAT", category: 'FAULT', description: "Floating ended before the target was reached" },
  { code: 222, source: "CASHBOX_PAID", category: 'OPERATION', description: "Notes were moved to the cashbox during a payout or float" },
  { code: 223, source: "COIN_CREDIT", category: 'OPERATION', description: "A coin was credited (coin devices only)" },
  { code: 224, source: "NOTE_PATH_OPEN", category: 'WARNING', description: "The note path is open" },
  { code: 225, source: "NOTE_CLEARED_FROM_FRONT", category: 'STATUS', description: "A note found at power-up was rejected to the front" },
  { code: 226, source: "NOTE_CLEARED_TO_CASHBOX", category: 'STATUS', description: "A note found at power-up was moved to the cashbox" },
  { code: 227, source: "CASHBOX_REMOVED", category: 'WARNING', description: "The cashbox was removed" },
  { code: 228, source: "CASHBOX_REPLACED", category: 'STATUS', description: "The cashbox was put back" },
  { code: 229, source: "BAR_CODE_TICKET_VALIDATED", category: 'OPERATION', description: "A bar code ticket was read (ticket devices only)" },
  { code: 230, source: "FRAUD_ATTEMPT", category: 'WARNING', description: "A fraud attempt was detected" },
  { code: 231, source: "STACKER_FULL", category: 'WARNING', description: "The cashbox (stacker) is full" },
  { code: 232, source: "DISABLED", category: 'STATUS', description: "The unit is disabled" },
  { code: 233, source: "UNSAFE_NOTE_JAM", category: 'FAULT', description: "A note is jammed where the customer can reach it" },
  { code: 234, source: "SAFE_NOTE_JAM", category: 'FAULT', description: "A note is jammed inside the unit, out of the customer's reach" },
  { code: 235, source: "NOTE_STACKED", category: 'OPERATION', description: "A note reached the cashbox" },
  { code: 236, source: "NOTE_REJECTED", category: 'OPERATION', description: "A note was refused and given back" },
  { code: 237, source: "NOTE_REJECTING", category: 'OPERATION', description: "A note is being refused" },
  { code: 238, source: "CREDIT_NOTE", category: 'OPERATION', description: "An accepted note was credited" },
  { code: 239, source: "READ_NOTE", category: 'OPERATION', description: "A note is being read" },
  { code: 240, source: "OK", category: 'COMMAND', description: "Reply: command done" },
  { code: 241, source: "SLAVE_RESET", category: 'STATUS', description: "The unit restarted" },
  { code: 242, source: "COMMAND_NOT_KNOWN", category: 'COMMAND', description: "Reply: unknown command" },
  { code: 243, source: "WRONG_NO_PARAMETERS", category: 'COMMAND', description: "Reply: wrong number of parameters" },
  { code: 244, source: "PARAMETER_OUT_OF_RANGE", category: 'COMMAND', description: "Reply: parameter out of range" },
  { code: 245, source: "COMMAND_CANNOT_BE_PROCESSED", category: 'COMMAND', description: "Reply: command cannot be processed now" },
  { code: 246, source: "SOFTWARE_ERROR", category: 'FAULT', description: "Software error in the unit" },
  { code: 248, source: "FAIL", category: 'FAULT', description: "General failure" },
  { code: 250, source: "KEY_NOT_SET", category: 'WARNING', description: "The encryption key is not set" },
];
