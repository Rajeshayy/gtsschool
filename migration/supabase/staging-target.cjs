"use strict";

const { createHash, X509Certificate } = require("node:crypto");
const { checkServerIdentity, TLSSocket } = require("node:tls");
const approvedTargets = require("./staging-allowlist.json");

const refPattern = /^[a-z0-9]{20}$/;
const digestPattern = /^[a-f0-9]{64}$/;
const error = () => new Error("Staging target rejected. Verify the approved direct endpoint and pinned TLS certificate authority.");

function approveStagingTarget(input, allowlist = approvedTargets) {
  if (!input || typeof input.projectRef !== "string" || !refPattern.test(input.projectRef) ||
      typeof input.connectionString !== "string" || !input.connectionString.startsWith("postgresql://") ||
      typeof input.ca !== "string" || !digestPattern.test(input.approvalNonce ?? "")) throw error();

  const entries = allowlist.filter(entry => entry.projectRef === input.projectRef && entry.purpose === "isolated-staging");
  if (entries.length !== 1) throw error();
  const approved = entries[0];
  const host = "db." + input.projectRef + ".supabase.co";
  if (approved.host !== host || approved.port !== 5432 || !/^[a-z0-9_]+$/.test(approved.database) ||
      !/^premia_staging_[a-z0-9_]+$/.test(approved.username) || !digestPattern.test(approved.caSha256)) throw error();

  let url, certificate, username, password;
  try {
    url = new URL(input.connectionString);
    certificate = new X509Certificate(input.ca);
    username = decodeURIComponent(url.username);
    password = decodeURIComponent(url.password);
  } catch {
    throw error();
  }
  const options = [...url.searchParams];
  if (url.protocol !== "postgresql:" || url.hostname !== host || (url.port || "5432") !== "5432" ||
      url.pathname !== "/" + approved.database || url.hash || username !== approved.username ||
      !password || /[\u0000-\u001f\u007f]/.test(password) ||
      options.length !== 1 || options[0][0] !== "sslmode" || options[0][1] !== "verify-full" ||
      (input.ca.match(/-----BEGIN CERTIFICATE-----/g) ?? []).length !== 1 || !certificate.ca ||
      createHash("sha256").update(certificate.raw).digest("hex") !== approved.caSha256) throw error();

  const verifyPeerName = (name, peerCertificate) => {
    if (name !== host) return error();
    return checkServerIdentity(host, peerCertificate);
  };

  function pinnedPeerChain(peer) {
    // A TLS server can omit its root from the chain. The last supplied
    // certificate must equal the pin or be signed by the pinned root.
    const seen = new Set();
    for (let depth = 0; peer?.raw && depth < 12; depth++) {
      const current = new X509Certificate(peer.raw);
      if (current.fingerprint256 === certificate.fingerprint256) return true;
      if (current.checkIssued(certificate) && current.verify(certificate.publicKey)) return true;
      if (seen.has(current.fingerprint256)) return false;
      seen.add(current.fingerprint256);
      const issuer = peer.issuerCertificate;
      if (!issuer?.raw) return false;
      const parent = new X509Certificate(issuer.raw);
      if (!current.checkIssued(parent) || !current.verify(parent.publicKey)) return false;
      peer = issuer;
    }
    return false;
  }

  return {
    projectRef: input.projectRef,
    approvalNonce: input.approvalNonce,
    connect: {
      host, port: 5432, database: approved.database, user: username, password,
      ssl: { ca: input.ca, rejectUnauthorized: true, servername: host, minVersion: "TLSv1.2", checkServerIdentity: verifyPeerName },
    },
    requireVerifiedPeer(socket) {
      if (!(socket instanceof TLSSocket) || !socket.encrypted || !socket.authorized ||
          socket.servername !== host || !["TLSv1.2","TLSv1.3"].includes(socket.getProtocol())) throw error();
      const peer = socket.getPeerCertificate(true);
      if (verifyPeerName(host, peer) || !pinnedPeerChain(peer)) throw error();
    },
  };
}

module.exports = { approveStagingTarget };
