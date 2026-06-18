"use client";

import { FormEvent, useRef, useState } from "react";
import Link from "next/link";

type DuplicateDisposition =
  | "created_unique"
  | "existing_returned"
  | "duplicate_candidate_created";

type CaptureState =
  | { status: "idle" }
  | { status: "submitting" }
  | {
      status: "success";
      inquiryId: string;
      duplicateDisposition: DuplicateDisposition;
    }
  | { status: "error"; message: string };

type InquiryResponseBody = {
  error?: unknown;
  duplicate?: {
    disposition?: unknown;
  };
  inquiry?: {
    id?: unknown;
  };
};

export default function IntakePage() {
  const [captureState, setCaptureState] = useState<CaptureState>({ status: "idle" });
  const isSubmittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isSubmittingRef.current) {
      return;
    }

    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const receivedAt = form.get("receivedAt")?.toString();
    const payload: {
      source?: string;
      channel?: string;
      channelMessageId?: string;
      senderName?: string;
      senderIdentifier?: string;
      originalMessage?: string;
      receivedAt?: string;
      attachmentReferences?: Array<{
        type?: string;
        label?: string;
        notes?: string;
      }>;
    } = {
      source: form.get("source")?.toString(),
      channel: form.get("channel")?.toString(),
      channelMessageId: form.get("channelMessageId")?.toString(),
      senderName: form.get("senderName")?.toString(),
      senderIdentifier: form.get("senderIdentifier")?.toString(),
      originalMessage: form.get("originalMessage")?.toString()
    };

    if (receivedAt) {
      const receivedDate = new Date(receivedAt);

      if (Number.isNaN(receivedDate.getTime())) {
        setCaptureState({
          status: "error",
          message: "Received timestamp must be a valid date and time."
        });
        return;
      }

      payload.receivedAt = receivedDate.toISOString();
    }

    const attachmentType = form.get("attachmentType")?.toString().trim();
    const attachmentLabel = form.get("attachmentLabel")?.toString().trim();
    const attachmentNote = form.get("attachmentNote")?.toString().trim();

    if (attachmentType || attachmentLabel || attachmentNote) {
      payload.attachmentReferences = [
        {
          type: attachmentType || "other",
          label: attachmentLabel,
          notes: attachmentNote
        }
      ];
    }

    isSubmittingRef.current = true;
    setCaptureState({ status: "submitting" });

    try {
      const response = await fetch("/api/inquiries", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload)
      });
      const body = await parseJsonResponse(response);

      if (!response.ok) {
        const message =
          typeof body?.error === "string" ? body.error : "Inquiry could not be captured.";

        setCaptureState({ status: "error", message });
        return;
      }

      if (typeof body?.inquiry?.id !== "string") {
        setCaptureState({
          status: "error",
          message: "Inquiry was captured, but the response was incomplete."
        });
        return;
      }

      setCaptureState({
        status: "success",
        inquiryId: body.inquiry.id,
        duplicateDisposition: parseDuplicateDisposition(body.duplicate?.disposition)
      });
      formElement.reset();
    } catch {
      setCaptureState({
        status: "error",
        message: "Inquiry could not be captured. Check the connection and try again."
      });
    } finally {
      isSubmittingRef.current = false;
    }
  }

  return (
    <main className="min-h-screen px-6 py-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-6 border-b border-slate-200 pb-5">
          <p className="text-sm font-semibold text-blue-700">Manual/Demo Intake</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-normal text-slate-950">
            Capture Inquiry
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Create a Messenger-shaped or demo inquiry record for the intake log.
          </p>
        </header>

        <form className="rounded-lg border border-slate-200 bg-white p-5" onSubmit={handleSubmit}>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-2 text-sm font-semibold text-slate-950">
              Source
              <select
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                defaultValue="manual_entry"
                name="source"
              >
                <option value="manual_entry">Manual entry</option>
                <option value="simulated_sample">Simulated sample</option>
                <option value="messenger_webhook">Messenger-shaped payload</option>
              </select>
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-950">
              Channel
              <select
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                defaultValue="demo"
                name="channel"
              >
                <option value="demo">Demo</option>
                <option value="messenger">Messenger</option>
              </select>
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-950">
              Sender name
              <input
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                maxLength={160}
                name="senderName"
                type="text"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-950">
              Sender identifier
              <input
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                maxLength={160}
                name="senderIdentifier"
                type="text"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-950 md:col-span-2">
              Channel message id
              <input
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                maxLength={160}
                name="channelMessageId"
                type="text"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-950 md:col-span-2">
              Received timestamp
              <input
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                name="receivedAt"
                type="datetime-local"
              />
            </label>

            <label className="grid gap-2 text-sm font-semibold text-slate-950 md:col-span-2">
              Original message
              <textarea
                className="min-h-32 rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                maxLength={5000}
                name="originalMessage"
                required
              />
            </label>

            <fieldset className="grid gap-4 rounded-md border border-slate-200 bg-slate-50 p-4 md:col-span-2 md:grid-cols-2">
              <legend className="px-1 text-sm font-semibold text-slate-950">
                Attachments noted
              </legend>
              <p className="md:col-span-2 text-sm leading-6 text-slate-600">
                Reference only. File contents are not available or processed.
              </p>

              <label className="grid gap-2 text-sm font-semibold text-slate-950">
                Attachment type
                <select
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                  defaultValue=""
                  name="attachmentType"
                >
                  <option value="">No attachment mentioned</option>
                  <option value="photo">Photo</option>
                  <option value="document">Document</option>
                  <option value="screenshot">Screenshot</option>
                  <option value="form">Form</option>
                  <option value="drawing">Drawing</option>
                  <option value="site_detail">Site detail</option>
                  <option value="equipment_list">Equipment list</option>
                  <option value="other">Other</option>
                </select>
              </label>

              <label className="grid gap-2 text-sm font-semibold text-slate-950">
                Attachment label
                <input
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                  maxLength={240}
                  name="attachmentLabel"
                  type="text"
                />
              </label>

              <label className="grid gap-2 text-sm font-semibold text-slate-950 md:col-span-2">
                Attachment note
                <input
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
                  maxLength={1000}
                  name="attachmentNote"
                  type="text"
                />
              </label>
            </fieldset>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-3">
            <button
              className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:bg-slate-400"
              disabled={captureState.status === "submitting"}
              type="submit"
            >
              {captureState.status === "submitting" ? "Capturing..." : "Create inquiry"}
            </button>
            <Link className="text-sm font-semibold text-blue-700" href="/inquiries">
              Open inquiry log
            </Link>
          </div>

          {captureState.status === "success" ? (
            <p
              aria-live="polite"
              className="mt-4 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-800"
              role="status"
            >
              {successMessage(captureState.duplicateDisposition, captureState.inquiryId)}
            </p>
          ) : null}

          {captureState.status === "error" ? (
            <p
              className="mt-4 rounded-md border border-red-200 bg-red-50 p-3 text-sm font-semibold text-red-800"
              role="alert"
            >
              {captureState.message}
            </p>
          ) : null}
        </form>
      </div>
    </main>
  );
}

async function parseJsonResponse(response: Response): Promise<InquiryResponseBody | null> {
  const contentType = response.headers.get("content-type");

  if (!contentType?.includes("application/json")) {
    return null;
  }

  try {
    return (await response.json()) as InquiryResponseBody;
  } catch {
    return null;
  }
}

function parseDuplicateDisposition(value: unknown): DuplicateDisposition {
  if (
    value === "existing_returned" ||
    value === "duplicate_candidate_created" ||
    value === "created_unique"
  ) {
    return value;
  }

  return "created_unique";
}

function successMessage(
  disposition: DuplicateDisposition,
  inquiryId: string
) {
  if (disposition === "existing_returned") {
    return `Existing inquiry referenced: ${inquiryId}`;
  }

  if (disposition === "duplicate_candidate_created") {
    return `Duplicate candidate captured: ${inquiryId}`;
  }

  return `Inquiry captured: ${inquiryId}`;
}
