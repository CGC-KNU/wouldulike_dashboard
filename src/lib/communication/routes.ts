const id = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
export type CommunicationSide = "owner" | "admin";
export function communicationMethods(path: string, side: CommunicationSide): readonly string[] | undefined {
  const admin = side === "admin";
  if (admin && path === "groups") return ["GET", "POST"];
  if (admin && ["audience-stores", "audience-summary"].includes(path)) return ["GET"];
  if (admin && new RegExp(`^groups/${id}$`).test(path)) return ["GET", "PATCH"];
  if (admin && new RegExp(`^groups/${id}/(members|delete-preview)$`).test(path)) return ["GET"];
  if (admin && new RegExp(`^groups/${id}/delete$`).test(path)) return ["POST"];
  if (["summary", "config"].includes(path)) return ["GET"];
  if (path === "preferences" && !admin) return ["GET", "PATCH"];
  if (path === "notices") return admin ? ["GET", "POST"] : ["GET"];
  if (new RegExp(`^notices/${id}$`).test(path)) return admin ? ["GET", "PATCH"] : ["GET"];
  if (new RegExp(`^notices/${id}/${admin ? "publish" : "read"}$`).test(path)) return ["POST"];
  if (path === "inquiries") return admin ? ["GET"] : ["GET", "POST"];
  if (new RegExp(`^inquiries/${id}$`).test(path)) return ["GET"];
  if (new RegExp(`^inquiries/${id}/messages$`).test(path)) return ["GET", "POST"];
  if (new RegExp(`^inquiries/${id}/(read${admin ? "|review" : ""})$`).test(path)) return ["POST"];
  if (path === "attachments" && !admin) return ["POST"];
  if (new RegExp(`^attachments/${id}$`).test(path) && !admin) return ["GET", "DELETE"];
  if (new RegExp(`^attachments/${id}/(?:${admin ? "download" : "complete|download"})$`).test(path)) return ["POST"];
  if (new RegExp(`^commands/${id}$`).test(path)) return ["GET"];
  return undefined;
}

export function communicationQueryKeys(path: string): readonly string[] {
  const keys = ["restaurant_id"];
  if (path === "groups" || path === "audience-stores" || /^groups\/.+\/(members|delete-preview)$/.test(path)) keys.push("q", "cursor", "limit");
  if (path === "audience-stores") keys.push("unassigned_only");
  if (path.endsWith("/delete-preview")) keys.push("preview_token");
  if (path === "notices" || path === "inquiries") keys.push("q", "category", "status", "cursor", "limit");
  if (path.startsWith("notices")) keys.push("unread_only", "q", "category");
  if (path === "inquiries") keys.push("source", "include_legacy");
  if (path.endsWith("/messages")) keys.push("before_sequence", "after_sequence", "limit");
  if (path.startsWith("commands/")) keys.push("operation");
  return keys;
}
