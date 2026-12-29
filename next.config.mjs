/** @type {import('next').NextConfig} */
export default {
  // Next.js 16.5 adds two automatic behaviours for AI agents: writing an AGENTS.md file
  // into the checkout and stopping a build over a security notice. Both are off so
  // `npm run dev` leaves the checkout clean and `npm run verify` stays repeatable.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
