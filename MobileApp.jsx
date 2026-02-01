import React, { useState, useRef, useEffect } from 'react';
import { Camera, RefreshCw, Scan, Zap, Info, X, Volume2, VolumeX, MessageSquare, Sparkles, Send } from 'lucide-react';

const App = () => {
  const [stream, setStream] = useState(null);
  const [facingMode, setFacingMode] = useState('environment'); 
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [isAutoScanning, setIsAutoScanning] = useState(false);
  const [isVoiceEnabled, setIsVoiceEnabled] = useState(true);
  const [error, setError] = useState(null);
  
  // ✨ State for LLM Features
  const [showChat, setShowChat] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [isChatLoading, setIsChatLoading] = useState(false);
  const [smartActions, setSmartActions] = useState([]);
  const [lastImageBase64, setLastImageBase64] = useState(null);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const autoScanTimer = useRef(null);

  const apiKey = ""; // Environment provided API key

  const startCamera = async () => {
    // Cleanup existing stream
    if (stream) {
      stream.getTracks().forEach(track => track.stop());
    }
    
    try {
      // Primary attempt: High quality environment/user camera
      const constraints = {
        video: { 
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 }
        },
        audio: false
      };

      let newStream;
      try {
        newStream = await navigator.mediaDevices.getUserMedia(constraints);
      } catch (e) {
        // Fallback: If "ideal" fails or device not found, try basic video
        console.warn("Retrying with basic video constraints...");
        newStream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }

      setStream(newStream);
      if (videoRef.current) {
        videoRef.current.srcObject = newStream;
      }
      setError(null);
    } catch (err) {
      // Final Catch: No camera available
      if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setError("No camera found. Please ensure hardware is connected.");
      } else {
        setError("Camera access denied. Please check permissions.");
      }
      console.error(err);
    }
  };

  useEffect(() => {
    startCamera();
    return () => {
      if (stream) stream.getTracks().forEach(track => track.stop());
      if (autoScanTimer.current) clearInterval(autoScanTimer.current);
    };
  }, [facingMode]);

  const flipCamera = () => {
    setFacingMode(prev => prev === 'user' ? 'environment' : 'user');
  };

  const speakText = async (text) => {
    if (!isVoiceEnabled || !apiKey) return;

    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Say naturally: ${text}` }] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: "Aoede" } 
              }
            }
          }
        })
      });

      const result = await response.json();
      const audioData = result.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

      if (audioData) {
        const audioBlob = await decodePCMtoWav(audioData, 24000);
        const audioUrl = URL.createObjectURL(audioBlob);
        const audio = new Audio(audioUrl);
        audio.play();
      }
    } catch (err) {
      console.error("Speech generation failed", err);
    }
  };

  const decodePCMtoWav = async (base64Data, sampleRate) => {
    const byteCharacters = atob(base64Data);
    const byteNumbers = new Array(byteCharacters.length);
    for (let i = 0; i < byteCharacters.length; i++) {
      byteNumbers[i] = byteCharacters.charCodeAt(i);
    }
    const byteArray = new Uint8Array(byteNumbers);
    const buffer = byteArray.buffer;
    const wavHeader = new ArrayBuffer(44);
    const view = new DataView(wavHeader);
    const writeString = (offset, string) => {
      for (let i = 0; i < string.length; i++) {
        view.setUint8(offset + i, string.charCodeAt(i));
      }
    };
    writeString(0, 'RIFF');
    view.setUint32(4, 36 + buffer.byteLength, true);
    writeString(8, 'WAVE');
    writeString(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeString(36, 'data');
    view.setUint32(40, buffer.byteLength, true);
    return new Blob([wavHeader, buffer], { type: 'audio/wav' });
  };

  const generateSmartActions = async (desc) => {
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Based on this visual description: "${desc}", suggest 3 short creative "Smart Actions" a user might want to take. Format as a JSON array of strings only. Examples: "Translate Text", "Identify Plant", "Find Similar Recipes".` }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      });
      const result = await response.json();
      const actionsText = result.candidates?.[0]?.content?.parts?.[0]?.text;
      const actions = JSON.parse(actionsText);
      setSmartActions(Array.isArray(actions) ? actions : []);
    } catch (e) {
      console.error("Smart Actions failed", e);
    }
  };

  const handleChat = async () => {
    if (!chatInput || !lastImageBase64) return;
    setIsChatLoading(true);
    const userMsg = chatInput;
    setChatInput("");
    
    try {
      const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{
            parts: [
              { text: `The user is looking at an image and asks: "${userMsg}". Answer based on visual details.` },
              { inlineData: { mimeType: "image/jpeg", data: lastImageBase64 } }
            ]
          }]
        })
      });
      const result = await response.json();
      const answer = result.candidates?.[0]?.content?.parts?.[0]?.text;
      if (answer) {
        setAnalysis(answer);
        if (isVoiceEnabled) speakText(answer);
      }
    } catch (err) {
      console.error("Chat failed", err);
    } finally {
      setIsChatLoading(false);
    }
  };

  const captureAndAnalyze = async (silent = false) => {
    if (!videoRef.current || !apiKey) return;
    
    if (!silent) setIsAnalyzing(true);
    
    const canvas = canvasRef.current;
    const video = videoRef.current;
    
    // Check if video is actually ready
    if (video.videoWidth === 0) return;

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    
    ctx.drawImage(video, 0, 0);
    const base64Image = canvas.toDataURL('image/jpeg', 0.8).split(',')[1];
    setLastImageBase64(base64Image);

    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-09-2025:generateContent?key=${apiKey}`;

    const payload = {
      contents: [{
        parts: [
          { text: "Identify the most prominent objects in this image. Give me a 2 sentence summary for audio description." },
          { inlineData: { mimeType: "image/jpeg", data: base64Image } }
        ]
      }]
    };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const result = await response.json();
      const text = result.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        setAnalysis(text);
        generateSmartActions(text);
        if (isVoiceEnabled) speakText(text);
      }
    } catch (err) {
      console.error("AI Analysis failed", err);
    } finally {
      setIsAnalyzing(false);
    }
  };

  const toggleAutoScan = () => {
    if (isAutoScanning) {
      clearInterval(autoScanTimer.current);
      setIsAutoScanning(false);
    } else {
      setIsAutoScanning(true);
      captureAndAnalyze();
      autoScanTimer.current = setInterval(() => captureAndAnalyze(true), 15000);
    }
  };

  return (
    <div className="fixed inset-0 bg-black flex flex-col font-sans text-white overflow-hidden select-none">
      {/* Header */}
      <div className="absolute top-0 left-0 right-0 z-20 pt-10 pb-4 px-6 flex justify-between items-center bg-gradient-to-b from-black/80 to-transparent">
        <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-transparent">
          Swapnil Vision
        </h1>
        <div className="flex gap-4">
          <button 
            onClick={() => setIsVoiceEnabled(!isVoiceEnabled)} 
            className={`p-2.5 rounded-full backdrop-blur-md transition-all active:scale-90 ${isVoiceEnabled ? 'bg-blue-500/50' : 'bg-white/10'}`}
          >
            {isVoiceEnabled ? <Volume2 size={22} /> : <VolumeX size={22} />}
          </button>
          <button onClick={flipCamera} className="p-2.5 bg-white/10 rounded-full backdrop-blur-md active:scale-90 transition-transform">
            <RefreshCw size={22} />
          </button>
        </div>
      </div>

      {/* Full Screen Camera Viewport */}
      <div className="relative flex-grow flex items-center justify-center overflow-hidden">
        {error ? (
          <div className="flex flex-col items-center gap-4 px-10 text-center">
             <div className="p-6 bg-red-500/20 rounded-full border border-red-500/40">
                <X size={48} className="text-red-500" />
             </div>
             <p className="text-xl font-semibold">{error}</p>
             <button onClick={startCamera} className="px-6 py-2 bg-white text-black rounded-full font-bold">Retry</button>
          </div>
        ) : (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover transition-all duration-700 ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`}
          />
        )}
        
        {/* Viewfinder Grid UI */}
        <div className="absolute inset-0 border-[1px] border-white/10 pointer-events-none m-8 rounded-3xl overflow-hidden">
            <div className="absolute top-0 left-0 w-12 h-12 border-t-4 border-l-4 border-blue-500 rounded-tl-2xl"></div>
            <div className="absolute top-0 right-0 w-12 h-12 border-t-4 border-r-4 border-blue-500 rounded-tr-2xl"></div>
            <div className="absolute bottom-0 left-0 w-12 h-12 border-b-4 border-l-4 border-blue-500 rounded-bl-2xl"></div>
            <div className="absolute bottom-0 right-0 w-12 h-12 border-b-4 border-r-4 border-blue-500 rounded-br-2xl"></div>
        </div>

        {isAutoScanning && (
          <div className="absolute inset-x-0 h-1 bg-blue-500/50 shadow-[0_0_20px_blue] animate-[scan_3.5s_linear_infinite]" style={{top: 0}}></div>
        )}
      </div>

      <canvas ref={canvasRef} className="hidden" />

      {/* Floating Smart Actions Row */}
      {smartActions.length > 0 && !analysis && !showChat && (
        <div className="absolute bottom-36 left-0 right-0 px-6 flex gap-3 overflow-x-auto no-scrollbar pb-2 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {smartActions.map((action, i) => (
                <button 
                    key={i} 
                    onClick={() => { setChatInput(action); setShowChat(true); }}
                    className="flex-shrink-0 px-5 py-2.5 bg-blue-600 shadow-xl backdrop-blur-md rounded-full text-sm font-semibold border border-blue-400/40 flex items-center gap-2 active:scale-95 transition-transform"
                >
                    <Sparkles size={16} className="text-blue-200" />
                    {action}
                </button>
            ))}
        </div>
      )}

      {/* Bottom Control Bar */}
      <div className="absolute bottom-0 left-0 right-0 px-8 pt-4 pb-12 flex flex-col items-center gap-6 bg-gradient-to-t from-black via-black/90 to-transparent">
        <div className="flex items-center gap-10">
            <button 
                onClick={toggleAutoScan}
                className={`p-5 rounded-full transition-all duration-300 active:scale-75 ${isAutoScanning ? 'bg-orange-500 shadow-[0_0_25px_rgba(249,115,22,0.6)]' : 'bg-white/10 backdrop-blur-md border border-white/5'}`}
            >
                <Zap size={28} fill={isAutoScanning ? "white" : "none"} />
            </button>

            <button 
                onClick={() => captureAndAnalyze()}
                disabled={isAnalyzing || !!error}
                className="w-24 h-24 bg-white rounded-full flex items-center justify-center active:scale-90 transition-all shadow-[0_0_40px_rgba(255,255,255,0.3)] disabled:opacity-50 group"
            >
                <div className="w-20 h-20 border-4 border-black/5 rounded-full flex items-center justify-center transition-all group-active:border-blue-500">
                    {isAnalyzing ? (
                        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                    ) : (
                        <Scan size={38} className="text-black" />
                    )}
                </div>
            </button>

            <button 
                onClick={() => setShowChat(!showChat)}
                className={`p-5 rounded-full backdrop-blur-md transition-all duration-300 active:scale-75 ${showChat ? 'bg-blue-500 shadow-[0_0_25px_rgba(59,130,246,0.5)]' : 'bg-white/10 border border-white/5'}`}
            >
                <MessageSquare size={28} />
            </button>
        </div>
      </div>

      {/* Bottom Sheet */}
      {(analysis || showChat) && (
        <div className="absolute bottom-0 left-0 right-0 z-40 bg-slate-900 rounded-t-[2.5rem] p-8 shadow-[0_-15px_60px_rgba(0,0,0,0.8)] animate-[slideUp_0.5s_cubic-bezier(0.16,1,0.3,1)] max-h-[75%] flex flex-col border-t border-white/10">
          <div className="w-16 h-1.5 bg-slate-700 rounded-full mx-auto mb-8 flex-shrink-0"></div>
          
          <div className="flex justify-between items-start mb-6 flex-shrink-0">
            <div className="flex flex-col">
                <h2 className="text-2xl font-bold text-blue-400 flex items-center gap-2 tracking-tight">
                    <Sparkles size={24} className="animate-pulse" />
                    AI Insights
                </h2>
                <p className="text-xs text-slate-500 font-medium uppercase tracking-widest mt-1">Swapnil Intelligence Engine</p>
            </div>
            <button 
                onClick={() => { setAnalysis(null); setShowChat(false); }} 
                className="p-2 bg-slate-800 rounded-full active:scale-90 transition-transform"
            >
                <X size={24} />
            </button>
          </div>

          <div className="flex-grow overflow-y-auto mb-6 text-slate-100 leading-relaxed text-xl whitespace-pre-wrap no-scrollbar pb-4 font-medium">
            {analysis || "I'm ready. Scan something or ask me a question about what you're seeing."}
            {isChatLoading && (
                <div className="mt-4 flex items-center gap-3 text-blue-400">
                    <div className="flex gap-1">
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                        <div className="w-2 h-2 bg-blue-500 rounded-full animate-bounce"></div>
                    </div>
                    <span className="text-sm font-bold uppercase tracking-widest">Processing</span>
                </div>
            )}
          </div>

          <div className="mt-auto pt-6 border-t border-slate-800 flex gap-3 pb-2">
             <input 
                type="text" 
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyPress={(e) => e.key === 'Enter' && handleChat()}
                placeholder="Ask follow-up..."
                className="flex-grow bg-slate-800/50 border border-slate-700 rounded-2xl px-5 py-4 text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/50 transition-all text-lg"
             />
             <button 
                onClick={handleChat}
                disabled={isChatLoading || !lastImageBase64}
                className="bg-blue-600 p-4 rounded-2xl disabled:opacity-30 active:scale-95 transition-all shadow-lg shadow-blue-900/20"
             >
                <Send size={24} />
             </button>
          </div>
        </div>
      )}

      <style>{`
        @keyframes scan {
          0% { transform: translateY(0vh); opacity: 0.1; }
          15% { opacity: 1; }
          85% { opacity: 1; }
          100% { transform: translateY(100vh); opacity: 0.1; }
        }
        @keyframes slideUp {
          from { transform: translateY(100%); }
          to { transform: translateY(0); }
        }
        .no-scrollbar::-webkit-scrollbar { display: none; }
        .no-scrollbar { -ms-overflow-style: none; scrollbar-width: none; }
      `}</style>
    </div>
  );
};

export default App;