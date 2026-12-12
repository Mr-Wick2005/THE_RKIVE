import React from 'react';
import { Loader2 } from 'lucide-react';

export default function ReaderLoginLoading() {
  return (
    <div className="min-h-screen bg-[#EAE3D7] paper-texture flex items-center justify-center p-6">
      <div className="cutout-card shadow-[8px_8px_0px_#1A1A1A] border-2 border-[#1A1A1A] p-10 text-center space-y-4 max-w-sm w-full">
        <Loader2 className="w-7 h-7 animate-spin mx-auto text-[#1B44B8]" />
        <p className="text-sm font-mono uppercase tracking-wider text-[#706B62]">
          Loading The Archive...
        </p>
      </div>
    </div>
  );
}
