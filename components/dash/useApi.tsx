"use client";

import { useEffect, useState, type ReactNode } from "react";
import { signIn } from "next-auth/react";
import s from "./Dash.module.css";

// Tải số liệu qua API có kiểm tra quyền. Số liệu không nằm sẵn trong bundle:
// proxy chặn được trang chứ không chặn file tĩnh.

type State<T> =
  | { status: "loading" }
  | { status: "unauthenticated" }
  | { status: "forbidden"; email?: string }
  | { status: "error"; message: string }
  | { status: "ready"; payload: T };

export function useApi<T>(url: string | null) {
  const [state, setState] = useState<State<T>>({ status: "loading" });
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    fetch(url)
      .then(async (res) => {
        if (cancelled) return;
        if (res.status === 401) return setState({ status: "unauthenticated" });
        if (res.status === 403) {
          const body = await res.json().catch(() => ({}));
          return setState({ status: "forbidden", email: body?.email });
        }
        if (!res.ok) return setState({ status: "error", message: `Máy chủ trả lỗi ${res.status}.` });
        const payload = (await res.json()) as T;
        if (!cancelled) setState({ status: "ready", payload });
      })
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: "error", message: err instanceof Error ? err.message : "Không gọi được API." });
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  return state;
}

/** Màn chờ / chặn quyền. Trả null khi đã có số. */
export function gateFor<T>(state: State<T>, what: string): ReactNode {
  switch (state.status) {
    case "loading":
      return (
        <div className={s.gate} role="status" aria-live="polite">
          <div className={s.spin} />
          <p>Đang tải số liệu…</p>
        </div>
      );
    case "unauthenticated":
      return (
        <div className={s.gate}>
          <h2>Cần đăng nhập</h2>
          <p>{what} chỉ mở cho tài khoản @ghn.vn được cấp quyền. Đăng nhập để xem.</p>
          <button type="button" onClick={() => signIn("google")}>
            Đăng nhập bằng Google
          </button>
        </div>
      );
    case "forbidden":
      return (
        <div className={s.gate}>
          <h2>Tài khoản chưa được cấp quyền</h2>
          <p>
            {state.email ? (
              <>
                Tài khoản <code>{state.email}</code> chưa nằm trong danh sách được xem {what.toLowerCase()}.
              </>
            ) : (
              <>Tài khoản đang đăng nhập chưa được xem {what.toLowerCase()}.</>
            )}{" "}
            Liên hệ người quản trị Control Tower để được bổ sung.
          </p>
          <button type="button" className={s.ghost} onClick={() => signIn("google")}>
            Đăng nhập bằng tài khoản khác
          </button>
        </div>
      );
    case "error":
      return (
        <div className={s.gate}>
          <h2>Không tải được số liệu</h2>
          <p>{state.message}</p>
        </div>
      );
    default:
      return null;
  }
}
