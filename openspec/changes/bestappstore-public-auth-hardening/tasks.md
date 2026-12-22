## 1. Public authentication
- [x] 1.1 Test and enforce trusted production reset links
- [x] 1.2 Test and implement neutral recovery for existing accounts only
- [x] 1.3 Test and enforce registration and shared reset limits
- [x] 1.4 Verify regressions, type checking, Webpack build and diff

## Local validation
- Focused security and consent tests passed 104/104. TypeScript and Webpack passed.
- Regression runs covered 98 suites in two groups. Zeabur passed 7/7 against loopback. The remaining 97 suites passed 635/637.
- Two baseline assertions still require the old catalog entitlement guard and middleware matcher. Preserve these failures for separate review before release.
