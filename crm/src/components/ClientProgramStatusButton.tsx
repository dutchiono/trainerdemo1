"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function ClientProgramStatusButton({ assignmentId, active }: { assignmentId: string; active: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message,setMessage] = useState("");
  const [failed,setFailed] = useState(false);
  async function update() {
    if(busy) return;
    setBusy(true);setMessage("");setFailed(false);
    try {
      const response=await fetch(`/api/program-assignments/${assignmentId}/status`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:active?"COMPLETED":"ACTIVE"})});
      if(!response.ok) {
        const result=await response.json().catch(()=>null) as {error?:string}|null;
        setMessage(result?.error || "Could not update this assignment. Try again.");setFailed(true);return;
      }
      setMessage(active?"Assignment completed.":"Assignment reopened.");router.refresh();
    } catch {setMessage("Could not update this assignment. Try again.");setFailed(true);}
    finally {setBusy(false);}
  }
  return <span className="inline-flex flex-col items-start gap-1"><button type="button" disabled={busy} onClick={()=>void update()} className="text-xs font-bold underline disabled:opacity-50">{busy?"Saving…":active?"Complete":"Reopen"}</button>{message&&<span role={failed?"alert":"status"} className="text-xs text-field-forest">{message}</span>}</span>;
}
