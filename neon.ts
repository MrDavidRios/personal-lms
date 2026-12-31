import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  // Declare your Neon services here
  auth: false,
  functions: {
    registerdevice: { name: "Register device", source: "./functions/register-device/index.ts" },
    users: { name: "Users", source: "./functions/users/index.ts", env: { CORS_ORIGINS: { value: process.env["CORS_ORIGINS"], required: false } } },
    courses: { name: "Courses", source: "./functions/courses/index.ts", env: { CORS_ORIGINS: { value: process.env["CORS_ORIGINS"], required: false } } },
    assignments: { name: "Assignments", source: "./functions/assignments/index.ts", env: { CORS_ORIGINS: { value: process.env["CORS_ORIGINS"], required: false } } },
    reminders: {
      name: "Reminder dispatcher",
      source: "./functions/reminders/index.ts",
      env: {
        APNS_TEAM_ID: { value: process.env["APNS_TEAM_ID"], required: true },
        APNS_KEY_ID: { value: process.env["APNS_KEY_ID"], required: true },
        APNS_BUNDLE_ID: { value: process.env["APNS_BUNDLE_ID"], required: true },
        APNS_AUTH_KEY: { value: process.env["APNS_AUTH_KEY"], required: true },
      },
    },
  },
  // Fires the reminders function every 30 minutes (UTC).
  triggers: {
    "reminders-every-30m": {
      type: "schedule",
      function: "reminders",
      cron: "*/30 * * * *",
    },
  },
  // Branch policy: per-branch tuning
  branch: (branch) => {
    if (branch.isDefault) {
      // Default branch: no overrides, uses project defaults
      return {};
    }
    if (!branch.exists) {
      // New non-default branches: auto-expire
      // Run `neon checkout <name>` to create a new branch with these settings
      return { ttl: "7d" };
    }
    // Existing branch: no changes
    return {};
  },
});
