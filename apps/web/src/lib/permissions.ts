import type { OrgRole, PlatformRole } from "@/types/api";

export type EffectiveViewRole =
  | "platform_admin"
  | "owner"
  | "project_manager"
  | "member"
  | "auditor";

export interface SidebarNavItem {
  href: "/platform" | "/dashboard" | "/projects" | "/tasks" | "/analytics";
  label: "Platform Admin" | "Dashboard" | "Projects" | "Tasks" | "Analytics";
  section: string;
  description: string;
  readOnly?: boolean;
}

export function getEffectiveViewRole(input: {
  platformRole?: PlatformRole | null;
  orgRole?: OrgRole | null;
}): EffectiveViewRole {
  if (input.orgRole) {
    return input.orgRole;
  }
  if (input.platformRole === "platform_admin") {
    return "platform_admin";
  }
  return "member";
}

export function getSidebarNavItems(input: {
  platformRole?: PlatformRole | null;
  orgRole?: OrgRole | null;
}): SidebarNavItem[] {
  const effectiveRole = getEffectiveViewRole(input);
  const items: SidebarNavItem[] = [];

  if (input.platformRole === "platform_admin") {
    items.push({
      href: "/platform",
      label: "Platform Admin",
      section: "Platform",
      description: "Tenants & system status",
    });
  }

  if (effectiveRole === "platform_admin") {
    items.push({
      href: "/dashboard",
      label: "Dashboard",
      section: "Workspace",
      description: "Overview & org setup",
    });
    return items;
  }

  if (effectiveRole === "owner") {
    items.push(
      {
        href: "/dashboard",
        label: "Dashboard",
        section: "Overview",
        description: "Workspace, members & activity",
      },
      {
        href: "/projects",
        label: "Projects",
        section: "Organization",
        description: "Create & manage projects",
      },
      {
        href: "/tasks",
        label: "Tasks",
        section: "Organization",
        description: "Assign & track execution",
      },
      {
        href: "/analytics",
        label: "Analytics",
        section: "Organization",
        description: "Delivery, health & workload",
      }
    );
    return items;
  }

  if (effectiveRole === "project_manager") {
    items.push(
      {
        href: "/dashboard",
        label: "Dashboard",
        section: "Delivery",
        description: "Progress & notification jobs",
      },
      {
        href: "/projects",
        label: "Projects",
        section: "Delivery",
        description: "Manage project delivery",
      },
      {
        href: "/tasks",
        label: "Tasks",
        section: "Delivery",
        description: "Plan & assign team tasks",
      },
      {
        href: "/analytics",
        label: "Analytics",
        section: "Delivery",
        description: "Delivery, health & workload",
      }
    );
    return items;
  }

  if (effectiveRole === "auditor") {
    items.push(
      {
        href: "/dashboard",
        label: "Dashboard",
        section: "Audit & Compliance",
        description: "Timeline & team roles",
        readOnly: true,
      },
      {
        href: "/projects",
        label: "Projects",
        section: "Audit & Compliance",
        description: "Read-only project review",
        readOnly: true,
      },
      {
        href: "/tasks",
        label: "Tasks",
        section: "Audit & Compliance",
        description: "Read-only task inspection",
        readOnly: true,
      },
      {
        href: "/analytics",
        label: "Analytics",
        section: "Audit & Compliance",
        description: "Read-only delivery metrics",
        readOnly: true,
      }
    );
    return items;
  }

  items.push(
    {
      href: "/dashboard",
      label: "Dashboard",
      section: "My Work",
      description: input.orgRole ? "Assigned work & alerts" : "Create or join a workspace",
    },
    {
      href: "/projects",
      label: "Projects",
      section: "My Work",
      description: "Browse active projects",
      readOnly: true,
    },
    {
      href: "/tasks",
      label: "Tasks",
      section: "My Work",
      description: "Update assigned tasks",
    },
    {
      href: "/analytics",
      label: "Analytics",
      section: "My Work",
      description: "Team delivery & workload",
      readOnly: true,
    }
  );
  return items;
}

export function canManageOrgAndMembers(role: OrgRole | null | undefined): boolean {
  return role === "owner";
}

export function canManageProjects(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager";
}

export function canCreateOrAssignTasks(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager";
}

export function canEditTaskFields(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager" || role === "member";
}

export function canViewActivityLogs(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager" || role === "auditor";
}

export function canProcessNotificationJobs(role: OrgRole | null | undefined): boolean {
  return role === "owner" || role === "project_manager";
}

export function isReadOnlyRole(role: OrgRole | null | undefined): boolean {
  return role === "auditor";
}
