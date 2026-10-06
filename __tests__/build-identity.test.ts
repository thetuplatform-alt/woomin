import { execFileSync } from "child_process";
import fs from "fs";
import path from "path";

const ZEABUR_SHA = "126bcc34412c4575475fe3fd019229dc468c711b";
const MANUAL_SHA = "f7402bc5b35e802d6aeda3ed446a1af34c093b57";
const WRITER_PATH = path.join(
  process.cwd(),
  "scripts",
  "write-build-identity.cjs",
);

function resolveBuildIdentity(
  zeaburGitCommitSha?: string,
  gitCommitSha?: string,
): string {
  const args = [WRITER_PATH];

  if (zeaburGitCommitSha !== undefined || gitCommitSha !== undefined) {
    args.push(zeaburGitCommitSha ?? "");
  }

  if (gitCommitSha !== undefined) {
    args.push(gitCommitSha);
  }

  return execFileSync(process.execPath, args, { encoding: "utf8" }).trim();
}

describe("build identity resolution", () => {
  it("prefers a valid Zeabur-native SHA over a valid manual SHA", () => {
    expect(
      resolveBuildIdentity(ZEABUR_SHA, MANUAL_SHA),
    ).toBe(ZEABUR_SHA);
  });

  it("uses a valid manual SHA when Zeabur-native metadata is missing", () => {
    expect(resolveBuildIdentity(undefined, MANUAL_SHA)).toBe(MANUAL_SHA);
  });

  it("uses a valid manual SHA when Zeabur-native metadata is malformed", () => {
    expect(resolveBuildIdentity("not-a-full-sha", MANUAL_SHA)).toBe(
      MANUAL_SHA,
    );
  });

  it("uses the explicit fallback when both inputs are missing", () => {
    expect(resolveBuildIdentity()).toBe("unknown");
  });

  it("never accepts malformed values as the image identity", () => {
    expect(resolveBuildIdentity(`${ZEABUR_SHA}0`, "g".repeat(40))).toBe(
      "unknown",
    );
  });

  it("keeps the immutable image version-file contract", () => {
    const dockerfile = fs.readFileSync(
      path.join(process.cwd(), "Dockerfile"),
      "utf8",
    );

    expect(dockerfile).toContain("ARG ZEABUR_GIT_COMMIT_SHA");
    expect(dockerfile).toContain("ARG GIT_COMMIT_SHA");
    expect(dockerfile).toContain("> /src/GIT_COMMIT_SHA");
    expect(dockerfile).toContain(
      "COPY --from=builder /src/GIT_COMMIT_SHA ./GIT_COMMIT_SHA",
    );
  });
});
