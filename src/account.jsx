import { tr, diagnostic, setLanguage, dateLocale } from "../shared/locale.mjs";
import React, { useEffect, useState } from "react";
import { Logo } from "./art";
import { call } from "./dialogs";
import { initial } from "./data";
import "./account.css";
const preference = "aiseller.interfaceLanguage";
function applyLanguage(value) {
  setLanguage(value);
  document.documentElement.lang = dateLocale;
}
function readLanguage() {
  try {
    const saved = localStorage.getItem(preference);
    if (saved === "en" || saved === "zh") return saved;
  } catch {
    // Storage can be unavailable on a read-only profile.
  }
  return navigator.language.startsWith("en") ? "en" : "zh";
}
const firstLanguage = readLanguage();
applyLanguage(firstLanguage);

export function AccountGate({ App }) {
  const [state, set] = useState(null),
    [busy, wait] = useState(true),
    [error, fail] = useState("");
  const [locale, updateLocale] = useState(firstLanguage);
  const en = locale === "en";
  function showError(error) {
    fail(typeof error.cause === "string" ? error.cause : error.message);
  }
  function switchLanguage() {
    const next = en ? "zh" : "en";
    applyLanguage(next);
    try {
      localStorage.setItem(preference, next);
    } catch {
      // Keep the selected language for this session.
    }
    updateLocale(next);
    call("interfaceLanguage", next).catch(showError);
  }
  async function enter(login) {
    wait(true);
    fail("");
    try {
      const user = await call(login ? "accountLogin" : "accountStatus", locale);
      if (!user) return;
      const data = await call("load");
      if (!data.workspace) {
        data.workspace = initial();
        await call("save", data.workspace);
      }
      set({ user, data });
    } catch (e) {
      showError(e);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    enter(false);
  }, []);
  async function logout() {
    if (
      !window.confirm(
        tr("退出后，本机排期将暂停，已发出的请求无法撤回。确定退出？"),
      )
    )
      return;
    set(null);
    wait(true);
    try {
      if (!(await call("accountLogout")))
        fail("已从本机退出。网络异常，官网未确认令牌撤销。");
    } catch (e) {
      showError(e);
    } finally {
      wait(false);
    }
  }
  if (state)
    return (
      <App
        {...state}
        logout={logout}
        locale={locale}
        switchLanguage={switchLanguage}
      />
    );
  return (
    <main className="loginScreen">
      <button
        className="switchLocale"
        onClick={switchLanguage}
        title={tr("选择语言")}
      >
        {en ? "中文" : "English"}
      </button>
      <section>
        <Logo />
        <h1>AISeller</h1>
        <h2>{tr("登录后开始推广")}</h2>
        <p>{tr("全部功能免费。项目、草稿与排期保存在这台 Mac 上。")}</p>
        <button
          disabled={busy}
          className="loginStart"
          onClick={() => enter(true)}
        >
          {busy ? tr("等待登录…") : tr("使用浏览器登录或注册")} ↗
        </button>
        <p>{tr("在浏览器确认邮箱和账号，完成后自动返回。")}</p>
        {error && (
          <div role="alert">
            {diagnostic(error)}
            <button onClick={() => enter(false)}>{tr("重试")}</button>
          </div>
        )}
      </section>
    </main>
  );
}
