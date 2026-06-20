// Public API surface for @signal-engine/connectors.

export { JobPosting, deriveSlug, stripHtml } from "./ats/job";
export { greenhouse, greenhouseUrl } from "./ats/greenhouse";
export { lever, leverUrl } from "./ats/lever";
export { ashby, ashbyUrl } from "./ats/ashby";
export { jobsInterpreter } from "./ats/jobs-interpreter";

export {
  FINGERPRINTS,
  Fingerprint,
  PageSnapshot,
  matchFingerprints,
  techstack,
} from "./techstack/fingerprint";
export { techInterpreter } from "./techstack/tech-interpreter";

export { firmographicStub } from "./firmographic/stub";
