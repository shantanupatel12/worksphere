import crypto from "node:crypto";
import { expect, test } from "@playwright/test";

function tag(): string {
  return crypto.randomUUID().slice(0, 8);
}

test("user registers, creates org/project/task, and cross-tenant isolation holds", async ({
  page,
}) => {
  const idA = tag();
  const idB = tag();

  const userA = {
    name: `E2E Owner A ${idA}`,
    email: `e2e.a.${idA}@example.test`,
    password: "StrongPassword123!",
    orgName: `Alpha E2E ${idA}`,
    orgSlug: `alpha-e2e-${idA}`,
    projectName: `Alpha Project ${idA}`,
    taskTitle: `Alpha Secret Task ${idA}`,
  };

  const userB = {
    name: `E2E Owner B ${idB}`,
    email: `e2e.b.${idB}@example.test`,
    password: "StrongPassword123!",
    orgName: `Beta E2E ${idB}`,
    orgSlug: `beta-e2e-${idB}`,
  };

  // 1. Register User A
  await page.goto("/register");
  await page.getByLabel("Full name").fill(userA.name);
  await page.getByLabel("Email").fill(userA.email);
  await page.getByLabel("Password (minimum 8 characters)").fill(userA.password);
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/dashboard/);

  // 2. Create Organization A
  await page.getByPlaceholder("Acme Corp").fill(userA.orgName);
  await page.getByPlaceholder("acme-corp").fill(userA.orgSlug);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByText(`Workspace: ${userA.orgName}`)).toBeVisible();

  const orgAId = await page.evaluate(() =>
    window.sessionStorage.getItem("worksphere.activeOrgId")
  );
  expect(orgAId).toBeTruthy();

  const mainNav = page.getByRole("navigation", { name: "Main navigation" });

  // 3. Create Project A
  await mainNav.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page).toHaveURL(/\/projects/);
  await page.getByPlaceholder("Project name").fill(userA.projectName);
  await page.getByPlaceholder("Short description").fill("E2E tenant test project");
  await page.getByRole("button", { name: "Create project" }).click();
  await expect(page.getByText(userA.projectName)).toBeVisible({ timeout: 20_000 });

  // 4. Create Task A and verify version v1
  await mainNav.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(page).toHaveURL(/\/tasks/);
  await page.getByPlaceholder("Task title").fill(userA.taskTitle);
  await page.getByRole("button", { name: "Create task" }).click();
  await expect(page.getByText(userA.taskTitle)).toBeVisible();
  await expect(page.getByText("v1")).toBeVisible();

  // 5. Sign out User A
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login/);

  // 6. Register User B and create Organization B
  await page.goto("/register");
  await page.getByLabel("Full name").fill(userB.name);
  await page.getByLabel("Email").fill(userB.email);
  await page.getByLabel("Password (minimum 8 characters)").fill(userB.password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);

  await page.getByPlaceholder("Acme Corp").fill(userB.orgName);
  await page.getByPlaceholder("acme-corp").fill(userB.orgSlug);
  await page.getByRole("button", { name: "Create organization" }).click();
  await expect(page.getByText(`Workspace: ${userB.orgName}`)).toBeVisible();

  // 7. Verify User B cannot see User A's project or task
  await mainNav.getByRole("link", { name: "Projects", exact: true }).click();
  await expect(page.getByText(userA.projectName)).toHaveCount(0);

  await mainNav.getByRole("link", { name: "Tasks", exact: true }).click();
  await expect(page.getByText(userA.taskTitle)).toHaveCount(0);

  // 8. Verify direct cross-tenant API request from User B's session is rejected with 403
  const crossStatus = await page.evaluate(async (targetOrgId) => {
    const token = window.sessionStorage.getItem("worksphere.accessToken");
    const res = await fetch(
      `http://localhost:4000/api/v1/organizations/${targetOrgId}/tasks`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    return res.status;
  }, orgAId);
  expect(crossStatus).toBe(403);
});
