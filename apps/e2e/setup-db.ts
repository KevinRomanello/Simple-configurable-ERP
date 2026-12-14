// Before the API of the browser tests starts: a fresh database of their own (erp_e2e), with the migrations, the API's limited user
// and the base data. The same steps as the API tests (apps/api/test/global-setup.ts), on another database: the development data
// is never touched. Run with tsx from apps/api (its dependencies).
process.env.TEST_DB = "erp_e2e";
const { default: setup } = await import("../api/test/global-setup");
await setup();

export {}; // a module, for the await above
