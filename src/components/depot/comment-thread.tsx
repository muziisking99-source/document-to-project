import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useCommsStore } from "@/hooks/use-comms-store";
import { useDepotAuth } from "@/lib/depot-auth-context";
import { commsActorFromSession } from "@/lib/depot-comms/store";
import type { CommentRecordType } from "@/lib/depot-comms/rules";
import type { SiteCode } from "@/lib/depot-demo-data";

export function CommentThread({
  recordType,
  recordId,
  site,
}: {
  recordType: CommentRecordType;
  recordId: string;
  site: SiteCode | null;
}) {
  const session = useDepotAuth();
  const store = useCommsStore();
  const actor = commsActorFromSession(session);
  const comments = store.commentsFor(recordType, recordId);
  const [body, setBody] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState("");

  return (
    <section className="glass-panel space-y-3 rounded-2xl p-4">
      <h3 className="text-sm font-semibold">Comments</h3>
      <p className="text-xs text-muted-foreground">Use @FirstName to mention a colleague. Comments cannot be deleted.</p>
      <ul className="space-y-3">
        {comments.map((c) => (
          <li key={c.id} className="rounded-lg border border-border px-3 py-2 text-sm">
            <p className="font-medium">
              {c.authorName}
              {c.editedAt ? " · edited" : ""}
            </p>
            {editingId === c.id ? (
              <div className="mt-2 space-y-2">
                <Input value={editBody} onChange={(e) => setEditBody(e.target.value)} />
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => {
                      try {
                        store.editComment(actor, c.id, editBody);
                        setEditingId(null);
                        toast.success("Comment updated");
                      } catch (error) {
                        toast.error(error instanceof Error ? error.message : "Edit failed");
                      }
                    }}
                  >
                    Save
                  </Button>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                    Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <p className="mt-1 whitespace-pre-wrap">{c.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">{new Date(c.createdAt).toLocaleString()}</p>
                {(c.authorId === actor.id || session.role === "owner") && (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="mt-1"
                    onClick={() => {
                      setEditingId(c.id);
                      setEditBody(c.body);
                    }}
                  >
                    Edit
                  </Button>
                )}
                {c.history.length > 0 && (
                  <details className="mt-1 text-xs text-muted-foreground">
                    <summary>History ({c.history.length})</summary>
                    <ul className="mt-1 space-y-1">
                      {c.history.map((h, i) => (
                        <li key={`${h.at}-${i}`}>
                          {h.who}: {h.body}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </>
            )}
          </li>
        ))}
        {comments.length === 0 && <li className="text-sm text-muted-foreground">No comments yet.</li>}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Input
          className="min-w-[12rem] flex-1"
          placeholder="Write a comment… @Name to mention"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button
          type="button"
          onClick={() => {
            try {
              store.addComment(actor, { recordType, recordId, site, body });
              setBody("");
              toast.success("Comment added");
            } catch (error) {
              toast.error(error instanceof Error ? error.message : "Failed");
            }
          }}
        >
          Post
        </Button>
      </div>
    </section>
  );
}
