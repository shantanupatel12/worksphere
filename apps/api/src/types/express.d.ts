export type PlatformRole = "user" | "platform_admin";
export type OrgRole = "owner" | "project_manager" | "member" | "auditor";
export type OrgStatus = "active" | "suspended";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  platformRole: PlatformRole;
}

export interface TenantContext {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  organizationStatus: OrgStatus;
  role: OrgRole;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      user?: AuthenticatedUser;
      tenant?: TenantContext;
    }
  }
}

export {};
