# TODO - run fully real then deploy

- [ ] Gather deploy/run instructions from repo config files (docker-compose, vercel.json, ecosystem.config.js, package scripts)
- [ ] Decide which deployment target to use (Vercel vs Docker/PM2 vs self-hosted)
- [ ] Verify backend can start locally (Mongo + Redis connectivity) and API health endpoint works
- [ ] Verify frontend assets are served correctly and key API routes respond
- [ ] Run backend tests + lint to ensure real execution is clean
- [ ] Run any DB seed/migrations required (superadmin + roles)
- [ ] Build/package for target (if needed) and start in production mode
- [ ] Confirm socket.io + notification flows work end-to-end in real runtime
- [ ] Deploy using chosen method and verify health + smoke tests post-deploy

