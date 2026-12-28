import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";

import { getCeremonyConfig } from "@/lib/ceremony-config";
import {
  getAllCircuitStates,
  getCircuitState,
  getManifest,
  hasParticipantContributedToCircuit,
  isCeremonyActive,
  pruneExpiredEntries,
  reconcileFront,
  resolveMaxActiveSeconds,
} from "@/lib/ceremony-state";
import { getParticipant } from "@/lib/participant-auth";
import { createUploadUrl, putBinary } from "@/lib/blob-store";

// Machine-readable reason a circuit refused work because it already hit its
// target. The client treats it as a seamless skip, never an error/retry. Kept in
// sync with the contribute route and the client (see useContributionFlow).
const CIRCUIT_TARGET_REACHED = "CIRCUIT_TARGET_REACHED";
const MAX_PROXY_UPLOAD_BYTES = 4_000_000;

async function authorizeUpload(request: Request, id: string) {
  const participant = await getParticipant(request);
  if (!participant) throw new Error("Unauthorized");

  const config = getCeremonyConfig();
  const manifest = await getManifest();
  const allCircuits = await getAllCircuitStates();

  if (!isCeremonyActive(manifest, allCircuits)) {
    throw new Error("Ceremony is not active");
  }

  if (await hasParticipantContributedToCircuit(participant.participantId, id)) {
    throw new Error("You have already contributed to this circuit");
  }

  const circuit = await getCircuitState(id);
  const circuitConfig = config.circuits.find((item) => item.id === id);
  if (
    circuitConfig &&
    circuit.totalContributions >= circuitConfig.targetContributions
  ) {
    throw new Error(CIRCUIT_TARGET_REACHED);
  }

  const pruned = pruneExpiredEntries(circuit.queue, config.queueTimeoutSeconds);
  const active = circuitConfig
    ? reconcileFront(pruned, {
        claimWindowSeconds: config.claimWindowSeconds,
        maxActiveSeconds: resolveMaxActiveSeconds(circuitConfig),
      }).queue
    : pruned;

  if (active[0]?.participantId !== participant.participantId) {
    throw new Error("Not at front of the queue");
  }

  return { config, participant };
}

function uploadErrorResponse(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  if (message === CIRCUIT_TARGET_REACHED) {
    return NextResponse.json(
      {
        error: "This circuit has already reached its contribution target.",
        reason: CIRCUIT_TARGET_REACHED,
      },
      { status: 409 },
    );
  }
  const status = message === "Unauthorized" ? 401 : 400;
  return NextResponse.json({ error: message }, { status });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    const { config, participant } = await authorizeUpload(request, id);
    const pathname = `${config.storage.pendingZkeyPrefix}/${id}/${participant.participantId}-${randomUUID()}.zkey`;
    return NextResponse.json(await createUploadUrl(pathname));
  } catch (error) {
    return uploadErrorResponse(error);
  }
}

// Mobile browsers occasionally fail cross-origin PUTs to an otherwise valid
// R2 signed URL. This same-origin endpoint is a bounded fallback; the normal
// desktop path still uploads directly to R2.
export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  try {
    const contentLength = Number(request.headers.get("content-length") ?? "0");
    if (contentLength > MAX_PROXY_UPLOAD_BYTES) {
      throw new Error("Contribution file is too large for proxy upload");
    }

    const { config, participant } = await authorizeUpload(request, id);
    const payload = new Uint8Array(await request.arrayBuffer());
    if (payload.byteLength === 0) throw new Error("Contribution file is empty");
    if (payload.byteLength > MAX_PROXY_UPLOAD_BYTES) {
      throw new Error("Contribution file is too large for proxy upload");
    }

    const pathname = `${config.storage.pendingZkeyPrefix}/${id}/${participant.participantId}-${randomUUID()}.zkey`;
    const stored = await putBinary(pathname, payload, { allowOverwrite: false });
    return NextResponse.json({ objectUrl: stored.url });
  } catch (error) {
    return uploadErrorResponse(error);
  }
}
