import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { generateInitialZkey, verify } from "@wonderland/cabure-crypto";

import { ceremonyConfig } from "../ceremony.config";
import { parseMpcParams } from "../src/lib/mpc-params";

const GENESIS_CHAIN_HASH = `0x${"0".repeat(64)}`;

function sha256(data: Uint8Array): string {
  return `0x${createHash("sha256").update(data).digest("hex")}`;
}

async function main() {
  if (
    ceremonyConfig.circuits.length !== 1 ||
    ceremonyConfig.circuits[0]?.id !== "deposit_label"
  ) {
    throw new Error("Local genesis generation requires a deposit_label-only ceremony.");
  }

  const circuit = ceremonyConfig.circuits[0];
  const [r1cs, ptau] = await Promise.all([
    readFile(path.resolve(circuit.artifacts.r1csPath)),
    readFile(path.resolve(circuit.artifacts.ptauPath)),
  ]);

  console.log(`Generating a fresh ${circuit.id} genesis zkey...`);
  const zkey = await generateInitialZkey(ptau, r1cs);
  if (!(await verify(r1cs, ptau, zkey))) {
    throw new Error(`Generated ${circuit.id} genesis zkey failed verification.`);
  }

  const { csHash } = await parseMpcParams(zkey, { maxContributions: 0 });
  const genesisZkeyHash = sha256(zkey);
  const outputRelativeDir = "public/genesis";
  const outputDir = path.resolve(...outputRelativeDir.split("/"));
  const localZkeyPath = `${outputRelativeDir}/${circuit.id}.genesis.zkey`;
  const transcriptFile = `${ceremonyConfig.slug}-init-transcript.json`;
  const genesisZkeyPath =
    `${ceremonyConfig.storage.zkeyPrefix}/${circuit.id}/genesis.zkey`;
  const initializedAt = new Date().toISOString();

  await mkdir(outputDir, { recursive: true });
  await writeFile(path.join(outputDir, `${circuit.id}.genesis.zkey`), zkey);
  await writeFile(
    path.join(outputDir, transcriptFile),
    JSON.stringify(
      {
        ceremony: {
          name: ceremonyConfig.name,
          slug: ceremonyConfig.slug,
          targetContributions: ceremonyConfig.targetContributions,
          endDate: ceremonyConfig.endDate,
          startedAt: Date.parse(initializedAt),
          initializedAt,
          genesisChainHash: GENESIS_CHAIN_HASH,
          provenance: ceremonyConfig.provenance,
        },
        circuits: [
          {
            circuitId: circuit.id,
            label: circuit.label,
            genesisZkeyHash,
            csHash,
            genesisZkeySize: zkey.length,
            genesisZkeyUrl: null,
            genesisZkeyPath,
            localZkeyPath,
            r1csPath: circuit.artifacts.r1csPath,
            ptauPath: circuit.artifacts.ptauPath,
          },
        ],
        storage: ceremonyConfig.storage,
        publication: {
          status: "local-genesis-generated",
          note: "Run pnpm init:ceremony with the new R2 and Redis credentials to publish this isolated ceremony.",
        },
      },
      null,
      2,
    ),
  );

  console.log(`Genesis SHA-256: ${genesisZkeyHash}`);
  console.log(`R2 path: ${genesisZkeyPath}`);
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  },
);
