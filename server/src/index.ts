import { createApp } from "./app.ts";

// The host sets PORT. On our own computers we use 3000.
const port = Number(process.env.PORT ?? 3000);

createApp().listen(port, (error) => {
  if (error) throw error;
  console.log(`Handback server listening on port ${port}`);
});
