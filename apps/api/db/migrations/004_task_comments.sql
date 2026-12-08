-- WorkSphere Migration 004: Task Comments
-- Additive migration: creates task_comments with same-tenant task FK, preserves history on member/user removal,
-- and extends activity_logs entity_type constraint to include 'comment'.

CREATE TABLE IF NOT EXISTS task_comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    task_id UUID NOT NULL,
    author_user_id UUID NULL REFERENCES users(id) ON DELETE SET NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- Enforces at DB level that commented task belongs to the exact same organization
    CONSTRAINT fk_task_comments_task_same_tenant
        FOREIGN KEY (organization_id, task_id)
        REFERENCES tasks(organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT chk_task_comments_body_nonempty CHECK (LENGTH(BTRIM(body)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_task_comments_org_task_created
    ON task_comments (organization_id, task_id, created_at ASC);

CREATE OR REPLACE TRIGGER trg_task_comments_updated_at
    BEFORE UPDATE ON task_comments
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Extend activity_logs entity_type check safely (additive)
ALTER TABLE activity_logs
    DROP CONSTRAINT IF EXISTS chk_activity_entity_type;

ALTER TABLE activity_logs
    ADD CONSTRAINT chk_activity_entity_type CHECK (
        entity_type IN ('organization', 'membership', 'project', 'task', 'notification_job', 'comment')
    );
