export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  platformRole: "user" | "platform_admin";
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: AuthenticatedUser;
    }
  }
}

export {};
