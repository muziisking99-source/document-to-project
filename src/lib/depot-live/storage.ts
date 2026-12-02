import { supabase } from "@/integrations/supabase/client";
import { isDepotLive } from "@/lib/depot-live/mode";

const BUCKET = "depot-docs";

/** Upload a file to depot-docs; returns storage path or a demo:// path in demo mode. */
export async function uploadDepotDoc(params: {
  siteCode: string;
  folder: "delivery-notes" | "pods" | "invoices" | "expenses" | "remittances" | "bank";
  fileName: string;
  blob: Blob | File;
}): Promise<string> {
  const safeName = params.fileName.replace(/[^\w.\-]+/g, "_");
  const path = `${params.siteCode}/${params.folder}/${Date.now()}-${safeName}`;

  if (!isDepotLive()) {
    return `demo://${path}`;
  }

  const { error } = await supabase.storage.from(BUCKET).upload(path, params.blob, {
    upsert: true,
    contentType: params.blob.type || "application/octet-stream",
  });
  if (error) {
    console.warn("[depot-live] storage upload failed", error);
    throw new Error(error.message || "Document upload failed");
  }
  return path;
}

export async function getDepotDocUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  if (path.startsWith("demo://") || path.startsWith("http")) return path;
  if (!isDepotLive()) return path;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 60 * 60);
  if (error) {
    console.warn("[depot-live] signed url failed", error);
    return path;
  }
  return data.signedUrl;
}

/** Read a local File picked by the user and upload it. */
export async function uploadPickedFile(
  siteCode: string,
  folder: Parameters<typeof uploadDepotDoc>[0]["folder"],
  file: File,
) {
  return uploadDepotDoc({ siteCode, folder, fileName: file.name, blob: file });
}
