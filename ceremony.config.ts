import { defaultCopy } from "./src/copy";

export type {
  CeremonyCircuitConfig,
  CeremonyConfig,
  CeremonyCopy,
  CeremonyTierConfig,
  CircuitArtifactsConfig,
  ClientCeremonyConfig,
  ClientCircuitConfig,
  TierId,
} from "./src/types/ceremony";

import type { CeremonyConfig, ClientCeremonyConfig } from "./src/types/ceremony";

const NAMESPACE = "deposit-ceremony";
const REDIS_PREFIX = `${NAMESPACE}:v1`;
const R2_PREFIX = `${NAMESPACE}/v1`;
const CIRCUITS_DIR = "circuits";

export const ceremonyConfig: CeremonyConfig = {
  name: "Zero1 Deposit Ceremony",
  slug: NAMESPACE,
  description:
    "Contribute fresh randomness to the independent Zero1 deposit circuit ceremony.",
  targetContributions: 500,
  startDate: "2026-12-27T00:00:00Z",
  endDate: "2027-01-05T00:00:00Z",
  provenance: {
    circuitRepository: "https://github.com/zero1develop/circuits",
    circuitCommit: "01ff00b60c3b1776fc742ffc6b071f23e94fbe63",
    circuitTag: "deposit-ceremony-release-BLS12-381",
    curve: "BLS12-381",
    ptauFile: "bls12381_powers_17.ptau",
    ptauSha256:
      "3612a8af7a073d97c4665b08ec783da547edb8578128ca6efc42de288b2616f6",
    beaconTime: "2027-01-05T12:00:00Z",
    beaconSlot: 16027199,
  },
  queueTimeoutSeconds: 300,
  claimWindowSeconds: 30,
  maxNoShows: 2,
  noShowCooldownSeconds: 900,
  verifyContributions: false,
  tiersEnabled: false,
  tiers: [],
  circuits: [
    {
      id: "deposit_label",
      label: "Deposit Label",
      description: "Deposit labeled funds into Zero1develop.",
      constraints: "1,908",
      targetContributions: 500,
      artifacts: {
        r1csPath: `${CIRCUITS_DIR}/deposit_label.r1cs`,
        ptauPath: `${CIRCUITS_DIR}/bls12381_powers_17.ptau`,
      },
    },
  ],
  branding: {
    shortName: "DP",
    accentColor: "#95C23A",
  },
  storage: {
    manifestPath: `${REDIS_PREFIX}:manifest`,
    circuitStatePrefix: `${REDIS_PREFIX}:circuits`,
    receiptsPath: `${REDIS_PREFIX}:receipts`,
    participantContributionsPrefix: `${REDIS_PREFIX}:contributions:participants`,
    participantsIndexPath: `${REDIS_PREFIX}:contributions:participants:index`,
    zkeyPrefix: `${R2_PREFIX}/zkeys`,
    pendingZkeyPrefix: `${R2_PREFIX}/contributions`,
    noShowPrefix: `${REDIS_PREFIX}:noshow`,
    runTokenPrefix: `${REDIS_PREFIX}:runtoken`,
  },
  copy: defaultCopy,
};

export function getCeremonyConfig(): CeremonyConfig {
  return ceremonyConfig;
}

export function getClientConfig(): ClientCeremonyConfig {
  const { circuits, ...rest } = ceremonyConfig;
  return {
    ...rest,
    circuits: circuits.map(({ artifacts, ...circuit }) => circuit),
  };
}
