-- WorkSphere Initial PostgreSQL Schema (Migration 001)
-- Targets PostgreSQL 15+ (Neon neondb).
-- Non-destructive: creates tables, constraints, indexes, and updated_at trigger.

-- Shared trigger function to keep updated_at current on row updates
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- 1. Organizations (tenants / companies)
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    slug VARCHAR(80) NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_organizations_slug UNIQUE (slug),
    CONSTRAINT chk_organizations_name_nonempty CHECK (LENGTH(BTRIM(name)) > 0),
    CONSTRAINT chk_organizations_slug_format CHECK (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
    CONSTRAINT chk_organizations_status CHECK (status IN ('active', 'suspended'))
);

-- 2. Users (global accounts + platform_role for platform_admin)
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) NOT NULL,
    full_name VARCHAR(120) NOT NULL,
    password_hash TEXT NOT NULL,
    platform_role VARCHAR(30) NOT NULL DEFAULT 'user',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_users_email_nonempty CHECK (LENGTH(BTRIM(email)) > 3),
    CONSTRAINT chk_users_full_name_nonempty CHECK (LENGTH(BTRIM(full_name)) > 0),
    CONSTRAINT chk_users_platform_role CHECK (platform_role IN ('user', 'platform_admin'))
);

-- Case-insensitive unique email
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_lower
    ON users (LOWER(email));

-- 3. Memberships (user <-> organization link with company role)
CREATE TABLE IF NOT EXISTS memberships (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(30) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_memberships_org_user UNIQUE (organization_id, user_id),
    CONSTRAINT chk_memberships_role CHECK (role IN ('owner', 'project_manager', 'member', 'auditor'))
);

CREATE INDEX IF NOT EXISTS idx_memberships_user_id
    ON memberships (user_id);

-- 4. Projects (strictly owned by an organization)
CREATE TABLE IF NOT EXISTS projects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Composite unique key enables cross-table tenant ownership foreign keys
    CONSTRAINT uq_projects_org_id_id UNIQUE (organization_id, id),
    CONSTRAINT chk_projects_name_nonempty CHECK (LENGTH(BTRIM(name)) > 0),
    CONSTRAINT chk_projects_status CHECK (status IN ('active', 'completed', 'archived'))
);

CREATE INDEX IF NOT EXISTS idx_projects_org_status_created
    ON projects (organization_id, status, created_at DESC);

-- 5. Tasks (strictly owned by an organization + same-tenant project, with optimistic concurrency version)
CREATE TABLE IF NOT EXISTS tasks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    project_id UUID NOT NULL,
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    status VARCHAR(20) NOT NULL DEFAULT 'todo',
    priority VARCHAR(20) NOT NULL DEFAULT 'medium',
    assigned_to UUID NULL,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    due_date TIMESTAMPTZ NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Composite unique key enables tenant-safe FKs from child records
    CONSTRAINT uq_tasks_org_id_id UNIQUE (organization_id, id),
    -- Enforces at DB level that the project belongs to the exact same organization
    CONSTRAINT fk_tasks_project_same_tenant
        FOREIGN KEY (organization_id, project_id)
        REFERENCES projects(organization_id, id)
        ON DELETE CASCADE,
    -- Enforces at DB level that any assigned user is a member of the exact same organization
    CONSTRAINT fk_tasks_assignee_same_tenant
        FOREIGN KEY (organization_id, assigned_to)
        REFERENCES memberships(organization_id, user_id)
        ON DELETE NO ACTION,
    CONSTRAINT chk_tasks_title_nonempty CHECK (LENGTH(BTRIM(title)) > 0),
    CONSTRAINT chk_tasks_status CHECK (status IN ('todo', 'in_progress', 'in_review', 'done')),
    CONSTRAINT chk_tasks_priority CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
    CONSTRAINT chk_tasks_version_positive CHECK (version >= 1)
);

CREATE INDEX IF NOT EXISTS idx_tasks_org_project_status
    ON tasks (organization_id, project_id, status);

CREATE INDEX IF NOT EXISTS idx_tasks_org_assigned_status
    ON tasks (organization_id, assigned_to, status)
    WHERE assigned_to IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_tasks_org_due_date
    ON tasks (organization_id, due_date)
    WHERE due_date IS NOT NULL;

-- 6. Activity Logs (tenant-scoped audit trail of actions)
CREATE TABLE IF NOT EXISTS activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    actor_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    entity_type VARCHAR(40) NOT NULL,
    entity_id UUID NOT NULL,
    action VARCHAR(60) NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_activity_entity_type CHECK (
        entity_type IN ('organization', 'membership', 'project', 'task', 'notification_job')
    ),
    CONSTRAINT chk_activity_action_nonempty CHECK (LENGTH(BTRIM(action)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_activity_logs_org_created
    ON activity_logs (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_activity_logs_org_entity
    ON activity_logs (organization_id, entity_type, entity_id);

-- 7. Notification Jobs (DB-backed queue with unique idempotency_key to prevent duplicate notifications)
CREATE TABLE IF NOT EXISTS notification_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    recipient_user_id UUID NOT NULL,
    task_id UUID NULL,
    event_type VARCHAR(60) NOT NULL,
    idempotency_key VARCHAR(255) NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    status VARCHAR(20) NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 3,
    last_error TEXT NULL,
    next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Prevents duplicate jobs/notifications across retries and repeated triggers
    CONSTRAINT uq_notification_jobs_idempotency_key UNIQUE (idempotency_key),
    -- Enforces at DB level that recipient belongs to the same organization
    CONSTRAINT fk_notification_jobs_recipient_same_tenant
        FOREIGN KEY (organization_id, recipient_user_id)
        REFERENCES memberships(organization_id, user_id)
        ON DELETE CASCADE,
    -- Enforces at DB level that optional task belongs to the same organization
    CONSTRAINT fk_notification_jobs_task_same_tenant
        FOREIGN KEY (organization_id, task_id)
        REFERENCES tasks(organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT chk_notification_jobs_event_nonempty CHECK (LENGTH(BTRIM(event_type)) > 0),
    CONSTRAINT chk_notification_jobs_key_nonempty CHECK (LENGTH(BTRIM(idempotency_key)) > 0),
    CONSTRAINT chk_notification_jobs_status CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
    CONSTRAINT chk_notification_jobs_attempts CHECK (attempts >= 0 AND max_attempts >= 1)
);

CREATE INDEX IF NOT EXISTS idx_notification_jobs_poll
    ON notification_jobs (status, next_run_at)
    WHERE status IN ('pending', 'failed');

CREATE INDEX IF NOT EXISTS idx_notification_jobs_org_created
    ON notification_jobs (organization_id, created_at DESC);

-- Attach updated_at triggers safely (idempotent across re-runs, PostgreSQL 14+)
CREATE OR REPLACE TRIGGER trg_organizations_updated_at
    BEFORE UPDATE ON organizations
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE TRIGGER trg_users_updated_at
    BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE TRIGGER trg_memberships_updated_at
    BEFORE UPDATE ON memberships
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE TRIGGER trg_projects_updated_at
    BEFORE UPDATE ON projects
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE TRIGGER trg_tasks_updated_at
    BEFORE UPDATE ON tasks
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE OR REPLACE TRIGGER trg_notification_jobs_updated_at
    BEFORE UPDATE ON notification_jobs
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
