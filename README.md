Cool bot made by Erycd14 for management and moderation operations idk 


## Running

```
npm install
npm start      # starts the bot (needs a .env in this folder)
npm test       # runs the tests in test/ (no token or database needed)
```

## Database

Tables are defined in `src/migrations/` (knex migrations). Never change tables by hand; add a migration instead.

```
npm run db:migrate              # create/update tables on the DATABASE_URL database
npm run db:status               # show which migrations have run
npm run db:new -- add_points    # create a new migration file to edit
```

## Layout

- `src/index.js` – bot entry point
- `src/commands/<category>/` – slash commands, grouped into folders (moderation, staff, community, fun, utility). Any `.js` file with `data` + `execute` in any subfolder is picked up automatically.
- `src/events/` – Discord event handlers
- `src/migrations/` – database table definitions; `knexfile.js` holds the shared DB config
- `test/` – tests; `test/helpers/mocks.js` has fake interactions and a fake database for testing commands
