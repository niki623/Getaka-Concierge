import { PrismaClient } from "@prisma/client";
import { PrismaConfigurationRepository } from "../src/server/configuration/repository";
import { seedBusinessConfigurations } from "../src/server/configuration/service";

const prisma = new PrismaClient();

async function main() {
  await seedBusinessConfigurations(new PrismaConfigurationRepository(prisma));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
