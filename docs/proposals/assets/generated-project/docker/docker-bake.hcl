# Reference bake file for a generated single-application project.
#
# Build the release image:
#   docker buildx bake -f docker/docker-bake.hcl production-nestjs
#
# Build the gated release with the size budget asserted (CI does this before publishing):
#   docker buildx bake -f docker/docker-bake.hcl production-nestjs-check
#
# Prove the gate still rejects a planted secret (this build must FAIL at security-check):
#   docker buildx bake -f docker/docker-bake.hcl security-check-self-test
#
# The self-test target is the automatable form of that probe: it sets
# FAIL_SECURITY_CHECK=1 for one build and must exit non-zero. CI runs it, so a broken
# scan cannot stay green by being nobody's job.
#
# There is no APP_NAME and there are no ALLOW_* switches: a single package is the
# repository, and the gate is fail-closed by construction.

variable "NODE_VERSION" {
  default = "22.23.5"
}

variable "IMAGE_PREFIX" {
  default = "example_app"
}

variable "TAG" {
  default = "local"
}

variable "MAX_RUNTIME_MB" {
  default = "200"
}

variable "FAIL_SECURITY_CHECK" {
  default = "0"
}

target "common" {
  context    = "."
  dockerfile = "docker/Dockerfile"
  args = {
    NODE_VERSION        = NODE_VERSION
    MAX_RUNTIME_MB      = MAX_RUNTIME_MB
    FAIL_SECURITY_CHECK = FAIL_SECURITY_CHECK
  }
}

target "security-check" {
  inherits = ["common"]
  target   = "security-check"
}

target "evidence" {
  inherits = ["common"]
  target   = "evidence"
}

target "production-nestjs" {
  inherits = ["common"]
  target   = "production-nestjs"
  tags     = ["${IMAGE_PREFIX}:${TAG}"]
}

target "production-nestjs-check" {
  inherits = ["common"]
  target   = "production-nestjs-check"
}

target "security-check-self-test" {
  inherits = ["common"]
  target   = "security-check"
  args = {
    FAIL_SECURITY_CHECK = "1"
  }
}

group "default" {
  targets = ["production-nestjs"]
}

group "gate" {
  targets = ["production-nestjs-check"]
}

group "self-verification" {
  targets = ["security-check-self-test"]
}
