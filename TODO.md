# TODO - Login / 2FA fix

- [x] Update `frontend/public/login.html` to support backend 2FA response `requiresTwoFactor`:
  - [ ] Add OTP input section (hidden by default)
  - [ ] On login submit: if `res.requiresTwoFactor` show OTP UI instead of redirecting
  - [ ] Submit OTP to `/auth/login` with `{ email, password, otp }` (per existing backend behavior)
  - [x] On OTP success: call `window.auth.setSession(res.data.accessToken, res.data.user)` and redirect
- [ ] Run a quick smoke test (manual):
  - [ ] Login with user that has 2FA enabled but no OTP => confirm OTP UI shows
  - [ ] Enter correct OTP => confirm redirect to `/`

