import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { getJob, getPreviews, nextAgent, retryPreviews } from "../api.js";
import { useMotion } from "../motion.jsx";
import { TEMPLATES, savedChoice } from "../../../shared/design.mjs";
import PickTheme from "./PickTheme.jsx";

// "Pick a template", after Agent 4 (design/arcwise-v3/source/Template.dc.html). "Build React site" starts Agent 5.
export default function TemplatePage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [job, setJob] = useState(null);
  const [template, setTemplate] = useState("floatbar");
  const [picked, setPicked] = useState({}); // colours and font the user chose; missing = the template's suggested one
  const { on: motion } = useMotion();
  const [playing, setPlaying] = useState(motion);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { setPlaying(motion); }, [motion]);

  // only a job that waits after Agent 4 has a template to pick: any other goes to its own page
  useEffect(() => {
    const ctl = new AbortController();
    const leave = () => navigate(`/app/${id}`, { replace: true });
    (async () => {
      try {
        const j = await getJob(id, ctl.signal);
        if (j.status?.state !== "waiting" || j.status.agent !== 4) return leave();
        // the previews are built on the first visit (and again if a build failed)
        if ((await getPreviews(id, ctl.signal)).state === "error") await retryPreviews(id);
        if (ctl.signal.aborted) return;
        setTemplate(savedChoice(j.meta).template);
        setJob(j);
      } catch (e) {
        if (e.name !== "AbortError") leave(); // the job page says what is wrong
      }
    })();
    return () => ctl.abort();
  }, [id, navigate]);

  async function build() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const { colours, font } = TEMPLATES[template];
      await nextAgent(id, 5, { template, colours, font, ...picked });
      navigate(`/app/${id}`);
    } catch (e) {
      setBusy(false);
      setError(e.message);
    }
  }

  if (!job) return <main id="main" className="page new" aria-busy="true"><h1 className="h">Pick a template</h1><p role="status">Loading…</p></main>;
  return (
    <PickTheme file={{ name: job.meta.originalName }} jobId={id} pages={job.result?.pageCount || 0} template={template} picked={picked} playing={playing} onPlaying={setPlaying}
      onTemplate={(key) => { if (key !== template) { setTemplate(key); setPicked({}); } }}
      onPick={(field, value) => setPicked((p) => ({ ...p, [field]: value }))}
      onStart={build} startLabel="Build React site" busy={busy} error={error} />
  );
}
