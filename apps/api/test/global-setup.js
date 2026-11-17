/** Jest global setup: point the suite at the dedicated test database. */
const crypto = require("crypto");

module.exports = async function globalSetup() {
  process.env.NODE_ENV = "test";
  process.env.LOG_LEVEL = "warn";
  process.env.DATABASE_URL =
    "postgresql://app_owner:app_owner@localhost:5432/ai_sales_test?schema=public";
  process.env.DATABASE_TENANT_URL =
    "postgresql://app_user:app_user@localhost:5432/ai_sales_test?schema=public";
  process.env.JWT_ACCESS_SECRET = crypto.randomBytes(32).toString("hex");
  process.env.JWT_REFRESH_SECRET = crypto.randomBytes(32).toString("hex");
};
