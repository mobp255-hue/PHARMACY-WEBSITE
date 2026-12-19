import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { Mic, MicOff, Phone, PhoneOff, Video } from "lucide-react";

type Signal = { kind: "offer" | "answer" | "candidate" | "hangup"; media?: "audio" | "video"; sdp?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit };
type Props = { socketRef: MutableRefObject<WebSocket | null>; threadId: string; disabled?: boolean };

export function ChatMediaControls({ socketRef, threadId, disabled = false }: Props) {
  const [recording, setRecording] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [callStatus, setCallStatus] = useState("");
  const [incoming, setIncoming] = useState<"audio" | "video" | null>(null);
  const [activeMedia, setActiveMedia] = useState<"audio" | "video" | null>(null);
  const [error, setError] = useState("");
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordTimerRef = useRef<number | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(false);
  const discardRecordingRef = useRef(false);
  const recordStartedRef = useRef(0);
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localRef = useRef<MediaStream | null>(null);
  const pendingOfferRef = useRef<Signal | null>(null);
  const candidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const localVideoRef = useRef<HTMLVideoElement>(null);

  function sendSignal(signal: Signal) {
    const socket = socketRef.current;
    if (!socket || socket.readyState !== WebSocket.OPEN) throw new Error("Chat is not connected. Reopen the chat and try again.");
    socket.send(JSON.stringify({ type: "call-signal", signal }));
  }

  async function flushCandidates(peer: RTCPeerConnection) {
    const queued = candidatesRef.current.splice(0);
    for (const candidate of queued) {
      try { await peer.addIceCandidate(candidate); } catch { /* Ignore stale ICE candidates. */ }
    }
  }

  function closeCall(sendHangup: boolean) {
    if (sendHangup) { try { sendSignal({ kind: "hangup" }); } catch { /* connection may already be closed */ } }
    peerRef.current?.close();
    peerRef.current = null;
    localRef.current?.getTracks().forEach((track) => track.stop());
    localRef.current = null;
    setLocalStream(null); setRemoteStream(null); setIncoming(null); setActiveMedia(null);
    setCallStatus(""); candidatesRef.current = []; pendingOfferRef.current = null;
  }

  function makePeer(media: "audio" | "video") {
    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }]
    });
    peer.onicecandidate = (event) => {
      if (event.candidate) {
        try { sendSignal({ kind: "candidate", candidate: event.candidate.toJSON() }); } catch { setCallStatus("Signalling connection interrupted. Retry the call."); }
      }
    };
    peer.ontrack = (event) => setRemoteStream(event.streams[0] ?? new MediaStream([event.track]));
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") setCallStatus("Connected · End-to-end media");
      if (peer.connectionState === "failed" || peer.connectionState === "disconnected") setCallStatus("Direct connection failed. Retry or switch networks; no paid relay is used.");
    };
    peerRef.current = peer;
    setActiveMedia(media);
    return peer;
  }

  async function getLocalMedia(media: "audio" | "video", expectedThreadId: string) {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser does not support microphone or camera access. Use the latest browser over HTTPS.");
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: media === "video" });
    if (threadIdRef.current !== expectedThreadId) {
      stream.getTracks().forEach((track) => track.stop());
      throw new Error("The selected conversation changed. Please start the call again.");
    }
    localRef.current = stream; setLocalStream(stream);
    return stream;
  }

  async function startCall(media: "audio" | "video") {
    const expectedThreadId = threadId;
    setError("");
    try {
      const socket = socketRef.current;
      if (!socket || socket.readyState !== WebSocket.OPEN) throw new Error("Connect to chat before starting a call.");
      const stream = await getLocalMedia(media, expectedThreadId);
      const peer = makePeer(media);
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      const offer = await peer.createOffer();
      if (threadIdRef.current !== expectedThreadId) { closeCall(false); return; }
      await peer.setLocalDescription(offer);
      if (threadIdRef.current !== expectedThreadId) { closeCall(false); return; }
      sendSignal({ kind: "offer", media, sdp: peer.localDescription ?? offer });
      setCallStatus("Calling pharmacy team… Waiting for acceptance");
    } catch (e) {
      closeCall(false);
      setError(e instanceof Error ? e.message : "Could not start the call. Check microphone and camera permissions.");
    }
  }

  async function acceptCall() {
    const expectedThreadId = threadId;
    const offer = pendingOfferRef.current;
    if (!offer?.sdp || !offer.media) return;
    setError("");
    try {
      const stream = await getLocalMedia(offer.media, expectedThreadId);
      const peer = makePeer(offer.media);
      stream.getTracks().forEach((track) => peer.addTrack(track, stream));
      await peer.setRemoteDescription(offer.sdp);
      if (threadIdRef.current !== expectedThreadId) { closeCall(false); return; }
      await flushCandidates(peer);
      if (threadIdRef.current !== expectedThreadId) { closeCall(false); return; }
      const answer = await peer.createAnswer();
      if (threadIdRef.current !== expectedThreadId) { closeCall(false); return; }
      await peer.setLocalDescription(answer);
      if (threadIdRef.current !== expectedThreadId) { closeCall(false); return; }
      sendSignal({ kind: "answer", sdp: peer.localDescription ?? answer });
      pendingOfferRef.current = null; setIncoming(null); setCallStatus("Joining call…");
    } catch (e) {
      closeCall(false);
      setError(e instanceof Error ? e.message : "Could not accept the call.");
    }
  }

  useEffect(() => {
    const receive = (event: Event) => {
      const signal = (event as CustomEvent<{ signal: Signal }>).detail?.signal;
      if (!signal) return;
      void (async () => {
        try {
          if (signal.kind === "offer" && signal.sdp && signal.media) {
            if (peerRef.current) { sendSignal({ kind: "hangup" }); closeCall(false); }
            pendingOfferRef.current = signal; setIncoming(signal.media);
            setCallStatus("Incoming " + (signal.media === "video" ? "video" : "audio") + " call");
          } else if (signal.kind === "answer" && signal.sdp && peerRef.current) {
            await peerRef.current.setRemoteDescription(signal.sdp);
            await flushCandidates(peerRef.current);
            setCallStatus("Connecting…");
          } else if (signal.kind === "candidate" && signal.candidate) {
            if (peerRef.current?.remoteDescription) await peerRef.current.addIceCandidate(signal.candidate);
            else candidatesRef.current.push(signal.candidate);
          } else if (signal.kind === "hangup") {
            closeCall(false); setCallStatus("The other participant ended the call.");
          }
        } catch {
          setCallStatus("Call setup failed. End the call and retry.");
        }
      })();
    };
    window.addEventListener("mp-call-signal", receive);
    return () => window.removeEventListener("mp-call-signal", receive);
  }, []);

  useEffect(() => {
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
    if (localVideoRef.current) localVideoRef.current.srcObject = localStream;
  }, [remoteStream, localStream]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      discardRecordingRef.current = true;
      if (recordTimerRef.current !== null) {
        window.clearTimeout(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* The recorder may already be stopping. */ }
      }
      recorderRef.current = null;
      recordStreamRef.current?.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;
      peerRef.current?.close();
      peerRef.current = null;
      localRef.current?.getTracks().forEach((track) => track.stop());
      localRef.current = null;
    };
  }, []);

  useEffect(() => {
    return () => {
      discardRecordingRef.current = true;
      if (recordTimerRef.current !== null) {
        window.clearTimeout(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
      const recorder = recorderRef.current;
      if (recorder && recorder.state !== "inactive") {
        try { recorder.stop(); } catch { /* The recorder may already be stopping. */ }
      }
      recorderRef.current = null;
      recordStreamRef.current?.getTracks().forEach((track) => track.stop());
      recordStreamRef.current = null;

      if (mountedRef.current) {
        closeCall(Boolean(peerRef.current || pendingOfferRef.current));
        setRecording(false);
        setUploading(false);
      } else {
        peerRef.current?.close();
        peerRef.current = null;
        localRef.current?.getTracks().forEach((track) => track.stop());
        localRef.current = null;
      }
    };
  }, [threadId]);

  async function toggleRecording() {
    setError("");
    if (recording) {
      if (recordTimerRef.current !== null) {
        window.clearTimeout(recordTimerRef.current);
        recordTimerRef.current = null;
      }
      const recorder = recorderRef.current;
      if (recorder && recorder.state === "recording") recorder.stop();
      if (mountedRef.current) setRecording(false);
      return;
    }
    try {
      if (!navigator.mediaDevices?.getUserMedia || !("MediaRecorder" in window)) throw new Error("Voice recording is not supported by this browser.");
      const recordingThreadId = threadId;
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current || threadIdRef.current !== recordingThreadId) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      recordStreamRef.current = stream;
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg"].find((type) => MediaRecorder.isTypeSupported(type)) || "";
      const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      const chunks: BlobPart[] = [];
      let recordingFailed = false;
      discardRecordingRef.current = false;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        if (recordStreamRef.current === stream) recordStreamRef.current = null;
        if (recorderRef.current === recorder) recorderRef.current = null;
        if (recordTimerRef.current !== null) {
          window.clearTimeout(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        if (!mountedRef.current || discardRecordingRef.current || recordingFailed || threadIdRef.current !== recordingThreadId) return;
        setRecording(false);

        const duration = Math.min(60, Math.max(1, Math.round((Date.now() - recordStartedRef.current) / 1000)));
        const blob = new Blob(chunks, { type: (recorder.mimeType || "audio/webm").split(";")[0] });
        if (!blob.size) return;
        if (blob.size > 8 * 1024 * 1024) {
          setError("Voice message exceeds 8 MB. Record a shorter message.");
          return;
        }

        const controller = new AbortController();
        uploadAbortRef.current = controller;
        setUploading(true);
        try {
          const form = new FormData();
          form.append("threadId", threadId);
          form.append("duration", String(duration));
          const extension = blob.type.includes("ogg") ? "ogg"
            : blob.type.includes("mp4") ? "m4a"
            : blob.type.includes("mpeg") ? "mp3"
            : blob.type.includes("wav") ? "wav" : "webm";
          form.append("file", blob, "voice-message." + extension);
          const response = await fetch("/api/chat/upload", {
            method: "POST",
            credentials: "same-origin",
            body: form,
            signal: controller.signal
          });
          const data = await response.json() as { filePath?: string; mimeType?: string; error?: string };
          if (!response.ok || !data.filePath) throw new Error(data.error || "Voice upload failed.");
          if (!mountedRef.current || discardRecordingRef.current || threadIdRef.current !== recordingThreadId) return;
          const socket = socketRef.current;
          if (!socket || socket.readyState !== WebSocket.OPEN) throw new Error("Voice uploaded but chat disconnected. Reopen chat and record again.");
          socket.send(JSON.stringify({ type: "voice", filePath: data.filePath, mimeType: data.mimeType, duration }));
        } catch (e) {
          if (mountedRef.current && !controller.signal.aborted) {
            setError(e instanceof Error ? e.message : "Could not send voice message.");
          }
        } finally {
          if (uploadAbortRef.current === controller) uploadAbortRef.current = null;
          if (mountedRef.current) setUploading(false);
        }
      };
      recorder.onerror = () => {
        recordingFailed = true;
        if (recordTimerRef.current !== null) {
          window.clearTimeout(recordTimerRef.current);
          recordTimerRef.current = null;
        }
        stream.getTracks().forEach((track) => track.stop());
        if (recordStreamRef.current === stream) recordStreamRef.current = null;
        if (recorderRef.current === recorder) recorderRef.current = null;
        if (mountedRef.current) {
          setRecording(false);
          setError("Voice recording stopped unexpectedly. Please try again.");
        }
      };
      recorderRef.current = recorder;
      recordStartedRef.current = Date.now();
      recorder.start();
      setRecording(true);
      recordTimerRef.current = window.setTimeout(() => {
        recordTimerRef.current = null;
        if (recorder.state === "recording") recorder.stop();
      }, 60000);
    } catch (e) {
      if (mountedRef.current) setError(e instanceof Error ? e.message : "Microphone access was denied.");
    }
  }

  return <div className="chat-media-controls">
    <div className="chat-media-actions">
      <button type="button" className="chat-media-button" onClick={() => void toggleRecording()} disabled={disabled || uploading || !!activeMedia}>
        {recording ? <MicOff size={16} /> : <Mic size={16} />}{recording ? "Stop recording" : "Voice message"}
      </button>
      <button type="button" className="chat-media-button" onClick={() => void startCall("audio")} disabled={disabled || !!activeMedia || !!incoming}><Phone size={16} /> Audio call</button>
      <button type="button" className="chat-media-button" onClick={() => void startCall("video")} disabled={disabled || !!activeMedia || !!incoming}><Video size={16} /> Video call</button>
      {uploading && <span className="chat-media-status">Sending voice…</span>}
    </div>
    {incoming && <div className="call-incoming"><strong>Incoming {incoming} call</strong><button type="button" onClick={() => void acceptCall()}>Accept</button><button type="button" onClick={() => { try { sendSignal({ kind: "hangup" }); } catch {} closeCall(false); }}>Decline</button></div>}
    {(activeMedia || callStatus) && <div className="call-stage">
      <div className="call-stage-top"><span>{callStatus || (activeMedia === "video" ? "Video call" : "Audio call")}</span><button type="button" className="call-end" onClick={() => closeCall(true)}><PhoneOff size={15} /> End call</button></div>
      {activeMedia === "video" && <div className="call-videos"><video ref={remoteVideoRef} autoPlay playsInline /><video ref={localVideoRef} autoPlay muted playsInline /></div>}
      {activeMedia === "audio" && <audio ref={(node) => { if (node) node.srcObject = remoteStream; }} autoPlay />}
    </div>}
    {error && <p className="form-error">{error}</p>}
  </div>;
}
