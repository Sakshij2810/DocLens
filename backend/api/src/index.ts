// backend/api/src/index.ts -> Entry point that starts the API server and listens on the configured port.

import "dotenv/config";
import { z } from "zod";
import { createApp } from "./app.js";

const config = z
  .object({
    API_PORT: z.coerce
      .number()
      .int()
      .positive()
      .default(process.env.PORT ? Number(process.env.PORT) : 4000),
  })
  .parse(process.env);

const app = createApp();

app.listen(config.API_PORT, () => {
  console.log(`DocLens API listening on http://localhost:${config.API_PORT}`);
});
