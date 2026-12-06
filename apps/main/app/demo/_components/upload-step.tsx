"use client";

import { useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { buttonDark, buttonLight } from "./ui";

export const UploadStep = ({
  onFiles,
  onSample,
  notice,
}: {
  onFiles: (files: FileList) => void;
  onSample: () => void;
  notice: string;
}) => {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  return (
    <section
      className={cn(
        "flex min-h-[calc(100vh-14rem)] flex-col items-center gap-12 lg:flex-row lg:gap-16",
      )}
    >
      <div className={cn("flex w-full flex-col items-start lg:w-1/2")}>
        <p className={cn("mb-3 font-secondary text-sm text-[#F17463] sm:mb-4")}>
          Avishkar 2026 · live demo
        </p>
        <h1
          className={cn(
            "text-4xl leading-[1.12] font-medium tracking-tight sm:text-5xl sm:leading-[1.08] lg:text-[3.5rem]",
          )}
        >
          Upload a report,
          <br />
          understand it in <span className={cn("text-[#F17463]")}>seconds</span>
        </h1>
        <p
          className={cn(
            "mt-5 max-w-lg font-secondary text-sm leading-relaxed text-zinc-500 sm:mt-6 sm:text-[15px]",
          )}
        >
          Drop a lab report, prescription or phone photo. MediSynth reads the values, flags
          what&apos;s out of range, and explains it in English, Hindi and Marathi.
        </p>

        <div
          onDragEnter={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            onFiles(e.dataTransfer.files);
          }}
          className={cn(
            "mt-8 w-full rounded-2xl border-[1.5px] border-dashed p-7 text-center transition-colors duration-150",
            over ? "border-[#F17463] bg-[#FDECE9]" : "border-zinc-300 bg-zinc-50",
          )}
        >
          <p className={cn("mb-4 font-secondary text-sm text-zinc-500")}>
            Drag report files here (PDF or photo), or
          </p>
          <div className={cn("flex flex-wrap justify-center gap-3")}>
            <button className={cn(buttonDark)} onClick={() => input.current?.click()}>
              Choose files
            </button>
            <button className={cn(buttonLight)} onClick={onSample}>
              Use sample: 3 reports
            </button>
          </div>
          <input
            ref={input}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png"
            multiple
            hidden
            onChange={(e) => {
              if (e.target.files) onFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </div>

        {notice && (
          <div className={cn("mt-4 rounded-xl bg-[#FDECE9] px-4 py-3 font-secondary text-sm")}>
            {notice}
          </div>
        )}

        <div className={cn("mt-7 flex items-center gap-1.5 font-secondary text-xs text-zinc-500")}>
          <span className={cn("h-1.5 w-1.5 rounded-full bg-green-700")} />
          Runs entirely on this laptop: no internet needed. Synthetic patients only.
        </div>
      </div>

      <div className={cn("hidden w-full justify-end lg:flex lg:w-1/2")}>
        <Image
          src="/assets/hero.svg"
          alt=""
          priority
          width={560}
          height={560}
          className={cn("pointer-events-none h-auto w-full scale-110 select-none")}
        />
      </div>
    </section>
  );
};
