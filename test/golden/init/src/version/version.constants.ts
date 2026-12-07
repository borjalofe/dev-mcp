/**
 * The version header this API requires on every versioned route.
 *
 * Change the header name here, and change it everywhere by changing this file.
 */
export const API_VERSION_HEADER = "X-API-Version";

/** The API versions this project serves. Health endpoints are exempt. */
export const SUPPORTED_API_VERSIONS: readonly string[] = ["1"];

/**
 * One code for the three ways the header can be wrong: absent, malformed and
 * unsupported. They share HTTP 400 on purpose, so a client cannot distinguish
 * "you sent nothing" from "you sent a version we do not serve" and guess at a
 * supported version by probing.
 */
export const UNSUPPORTED_API_VERSION = "UNSUPPORTED_API_VERSION";

/** A supported version is digits only; the header is not a free-text field. */
export const API_VERSION_PATTERN = /^[0-9]+$/;
