import { launch } from "./launch";

export default async function QuickAddClipboard() {
  await launch("clipboard");
}
