import { useState, useRef, useEffect } from "react";

/**
 * Hook to analyze vocal metrics during speech
 * Calculates energy (RMS) and detects hesitation gaps
 */
export function useVocalAnalysis() {
  const [metrics, setMetrics] = useState({
    avgEnergy: 0,
    hesitationCount: 0,
    confidenceLevel: 3,
  });
  
  const audioContextRef = useRef(null);
  const analyzerRef = useRef(null);
  const dataArrayRef = useRef(null);
  const lastSpeechTimeRef = useRef(0);
  const hesitationCountRef = useRef(0);
  const energyReadingsRef = useRef([]);
  const monitoringRef = useRef(false);

  const startVocalAnalysis = async () => {
    try {
      if (!audioContextRef.current) {
        const audioContext = new (window.AudioContext || window.webkitAudioContext)();
        audioContextRef.current = audioContext;
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const source = audioContextRef.current.createMediaStreamSource(stream);
      
      const analyzer = audioContextRef.current.createAnalyser();
      analyzer.fftSize = 2048;
      source.connect(analyzer);
      
      analyzerRef.current = analyzer;
      dataArrayRef.current = new Uint8Array(analyzer.frequencyBinCount);
      
      monitoringRef.current = true;
      lastSpeechTimeRef.current = Date.now();
      hesitationCountRef.current = 0;
      energyReadingsRef.current = [];
      
      // Monitor audio levels
      const monitor = () => {
        if (!monitoringRef.current) return;
        
        const dataArray = dataArrayRef.current;
        analyzerRef.current.getByteFrequencyData(dataArray);
        
        // Calculate RMS (energy/volume)
        let sum = 0;
        for (let i = 0; i < dataArray.length; i++) {
          sum += dataArray[i] * dataArray[i];
        }
        const rms = Math.sqrt(sum / dataArray.length);
        energyReadingsRef.current.push(rms);
        
        // Detect speech (threshold: 30)
        const isSpeaking = rms > 30;
        const now = Date.now();
        
        if (isSpeaking) {
          lastSpeechTimeRef.current = now;
        } else {
          // Check for hesitation gaps (3+ seconds of silence during speech)
          const silenceDuration = now - lastSpeechTimeRef.current;
          if (silenceDuration > 3000 && energyReadingsRef.current.length > 10) {
            hesitationCountRef.current++;
          }
        }
        
        requestAnimationFrame(monitor);
      };
      
      monitor();
    } catch (error) {
      console.error("Vocal analysis setup failed:", error);
    }
  };

  const stopVocalAnalysis = () => {
    monitoringRef.current = false;
    
    // Calculate average energy
    const avgEnergy = energyReadingsRef.current.length > 0
      ? energyReadingsRef.current.reduce((a, b) => a + b, 0) / energyReadingsRef.current.length
      : 0;
    
    // Determine energy level
    const energyLevel = avgEnergy < 40 ? "low" : avgEnergy < 80 ? "medium" : "high";
    
    // Estimate confidence (inverse of hesitation)
    const confidenceLevel = Math.max(1, Math.min(5, 5 - (hesitationCountRef.current * 0.5)));
    
    const result = {
      avgEnergy: Math.round(avgEnergy),
      energy: energyLevel,
      hesitationCount: hesitationCountRef.current,
      confidenceLevel: Math.round(confidenceLevel * 2) / 2,
    };
    
    setMetrics(result);
    return result;
  };

  return {
    metrics,
    startVocalAnalysis,
    stopVocalAnalysis,
  };
}
