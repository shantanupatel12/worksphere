-- WorkSphere Migration 003: Notifications
-- Records delivered notifications created by notification_jobs with strict tenant and idempotency guarantees.
-- Non-destructive: creates notifications table, constraints, and indexes.

CREATE TABLE IF NOT EXISTS notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    recipient_user_id UUID NOT NULL,
    task_id UUID NULL,
    notification_job_id UUID NOT NULL REFERENCES notification_jobs(id) ON DELETE CASCADE,
    event_type VARCHAR(60) NOT NULL,
    idempotency_key VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    read_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_notifications_job_id UNIQUE (notification_job_id),
    CONSTRAINT uq_notifications_idempotency_key UNIQUE (idempotency_key),
    CONSTRAINT fk_notifications_recipient_same_tenant
        FOREIGN KEY (organization_id, recipient_user_id)
        REFERENCES memberships(organization_id, user_id)
        ON DELETE CASCADE,
    CONSTRAINT fk_notifications_task_same_tenant
        FOREIGN KEY (organization_id, task_id)
        REFERENCES tasks(organization_id, id)
        ON DELETE CASCADE,
    CONSTRAINT chk_notifications_message_nonempty CHECK (LENGTH(BTRIM(message)) > 0)
);

CREATE INDEX IF NOT EXISTS idx_notifications_org_recipient_created
    ON notifications (organization_id, recipient_user_id, created_at DESC);
