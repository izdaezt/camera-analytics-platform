// Chạy mỗi lần container khởi động: phải chạy lại được nhiều lần mà không nhân đôi dữ liệu.
import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { seedDemo } from "../src/lib/demo-data";
import { DEFAULT_ROLES } from "../src/lib/permissions";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }) });

async function main() {
  const email = process.env.ADMIN_EMAIL?.toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Thiếu ADMIN_EMAIL hoặc ADMIN_PASSWORD trong .env");

  for (const role of DEFAULT_ROLES) {
    await db.role.upsert({ where: { name: role.name }, update: role.system ? { permissions: role.permissions } : {}, create: role });
  }
  const admin = await db.role.findUniqueOrThrow({ where: { name: DEFAULT_ROLES[0].name } });

  await db.user.upsert({
    where: { email },
    update: {},
    create: { email, name: "Quản trị", roleId: admin.id, passwordHash: await bcrypt.hash(password, 12) },
  });

  if (process.env.SEED_DEMO === "true") {
    await seedDemo(db);
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
