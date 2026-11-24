import "socket.io";

declare module "socket.io" {
  interface SocketData {
    userId?: string;
    isAdmin?: boolean;
    /** Staff who run sales (`SALEROOM_ACCESS`): they see who placed each bid on the lot feed. */
    canSeeBidders?: boolean;
    /** `staffRoles`: the staff roles in force when the ticket was issued. */
    ticketUser?: { id: string; sid?: string; role: string; staffRoles: readonly string[] };
  }
}
