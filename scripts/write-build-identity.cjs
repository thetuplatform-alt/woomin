const FULL_GIT_COMMIT_SHA = /^[0-9a-fA-F]{40}$/;
const UNKNOWN_BUILD_IDENTITY = "unknown";

function isValidGitCommitSha(value) {
  return typeof value === "string" && FULL_GIT_COMMIT_SHA.test(value);
}

function resolveBuildIdentity(zeaburGitCommitSha, gitCommitSha) {
  if (isValidGitCommitSha(zeaburGitCommitSha)) {
    return zeaburGitCommitSha;
  }

  if (isValidGitCommitSha(gitCommitSha)) {
    return gitCommitSha;
  }

  return UNKNOWN_BUILD_IDENTITY;
}

if (require.main === module) {
  const [, , zeaburGitCommitSha, gitCommitSha] = process.argv;
  process.stdout.write(
    `${resolveBuildIdentity(zeaburGitCommitSha, gitCommitSha)}\n`,
  );
}

module.exports = {
  UNKNOWN_BUILD_IDENTITY,
  isValidGitCommitSha,
  resolveBuildIdentity,
};
