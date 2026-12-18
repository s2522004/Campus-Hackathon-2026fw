// Loopback-only fake Supabase. Neither credentials nor browser cookies are printed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import { createBrowserClient } from "@supabase/ssr";

async function listen(server) {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return server.address().port;
}

test("Next.js + Supabase SSR: PKCE, Cookie, onboarding, redirects and logout (mock)", {
  timeout: 90000,
}, async t => {
  let complete = false;
  let broken = false;
  let logins = 0;
  let refreshes = 0;
  let expireSoon = false;
  const user = { id: "11111111-1111-1111-1111-111111111111", app_metadata: { provider: "google" },
    user_metadata: {}, email_confirmed_at: "2026-12-17T00:00:00Z" };
  let ledger = "absent";
  let account = { revision: 1, snapshot: {
    profile: {id:user.id,totalExp:190}, goals:[], milestones:[], taskLogs:[], expLogs:[],
    tasks: [{ id:"walk", userId:user.id, kind:"habit", goalId:null, milestoneId:null, isActive:true,
      title:"散歩", frequencyType:"once", expReward:500,
      evaluation:{ minutes:15, difficulty:3, contribution:4 } }],
  }};
  const fake = createServer(async (req, res) => {
    res.setHeader("Content-Type", "application/json");
    const path = req.url.split("?")[0];
    if (path === "/auth/v1/token") {
      let raw = "";
      for await (const chunk of req) raw += chunk;
      const { code_verifier, auth_code } = JSON.parse(raw);
      if (req.url.includes("grant_type=refresh_token")) {
        refreshes++;
        expireSoon = false;
      } else if (!code_verifier || auth_code !== "test-only") {
        res.writeHead(400).end(JSON.stringify({ message: "invalid test request" }));
        return;
      }
      res.end(JSON.stringify({ user, access_token: "local.fake.token", refresh_token: "local-only",
        token_type: "bearer", expires_in: expireSoon ? 2 : 3600 }));
    } else if (path === "/auth/v1/user") res.end(JSON.stringify(user));
    else if (path === "/auth/v1/logout") res.writeHead(204).end();
    else if (path === "/rest/v1/rpc/initialize_account") {
      logins++;
      if (broken) res.writeHead(400).end(JSON.stringify({ message: "test failure" }));
      else res.end(JSON.stringify(complete));
    } else if (path === "/rest/v1/rpc/record_task_reward") {
      if (ledger === "absent") res.writeHead(404).end(JSON.stringify({code:"PGRST202"}));
      else if (ledger === "conflict") res.writeHead(400).end(JSON.stringify({code:"P0001"}));
      else res.end(JSON.stringify({...account,netCoin:126}));
    } else if (path === "/rest/v1/user_growth") {
      const query = new URL(req.url, "http://localhost").searchParams;
      if (query.get("owner_id") !== "eq." + user.id) return res.writeHead(403).end("{}");
      res.end(JSON.stringify({ net_coin: 100 }));
    } else if (path === "/rest/v1/account_state") {
      const query = new URL(req.url, "http://localhost").searchParams;
      if (query.get("user_id") !== "eq." + user.id) return res.writeHead(403).end("{}");
      if (req.method === "PATCH") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        if (query.get("revision") !== "eq." + account.revision) return res.end("[]");
        account = JSON.parse(raw);
        return res.end(JSON.stringify([{revision:account.revision}]));
      }
      res.end(JSON.stringify([account]));
    } else if (path === "/rest/v1/profiles") {
      res.end(JSON.stringify([{ onboarding_completed: complete, account_created_at: "2026-12-17T00:00:00Z" }]));
    } else res.writeHead(404).end("{}");
  });
  const url = "http://127.0.0.1:" + await listen(fake);
  t.after(() => fake.close());
  const key = "sb_publishable_mock";
  const tmp = createServer();
  const port = await listen(tmp);
  await new Promise(resolve => tmp.close(resolve));
  const app = "http://localhost:" + port;
  const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
  const child = spawn(process.execPath, [next, "dev", "-H", "localhost", "-p", String(port)], {
    stdio: "ignore",
    env: { ...process.env, GOAL_AI_PROVIDER: "mock", NEXT_PUBLIC_SUPABASE_URL: url, NEXT_PUBLIC_SUPABASE_ANON_KEY: key,
      NEXT_PUBLIC_AVATAR_DEMO: "0", NEXT_PUBLIC_LOCAL_DEMO: "0", NEXT_PUBLIC_DEV_EMAIL: "0", NEXT_TELEMETRY_DISABLED: "1" },
  });
  t.after(() => child.kill("SIGTERM"));
  const jar = new Map();
  const browser = createBrowserClient(url, key, {
    auth: { autoRefreshToken: false, detectSessionInUrl: false }, isSingleton: false,
    cookies: {
      getAll: () => Array.from(jar, ([name, value]) => ({ name, value })),
      setAll: changes => changes.forEach(({ name, value }) => value ? jar.set(name, value) : jar.delete(name)),
    },
  });
  async function visit(path, expected, body, extraHeaders = {}) {
    const response = await fetch(app + path, {
      ...(body && { method:"POST", body:JSON.stringify(body) }),
      redirect: "manual",
      headers: { ...(body && {"Content-Type":"application/json; charset=utf-8"}), ...extraHeaders, cookie: Array.from(jar, ([k,v]) => k + "=" + encodeURIComponent(v)).join("; ") },
    });
    for (const entry of response.headers.getSetCookie()) {
      const [name, value] = entry.split(";")[0].split("=");
      if (value) jar.set(name, decodeURIComponent(value));
      else jar.delete(name);
    }
    if (typeof expected === "number") assert.equal(response.status, expected, path);
    else {
      assert.ok([303,307].includes(response.status), path + " status " + response.status);
      const dest = new URL(response.headers.get("location"), app);
      assert.equal(dest.origin, app);
      assert.equal(dest.pathname + dest.search, expected, path);
    }
    return response;
  }
  for (let n=0; n<100; n++) {
    if (child.exitCode !== null) throw Error("Next server exited");
    if (await fetch(app + "/login").catch(() => null)) break;
    await delay(150);
  }
  const loginPage = await visit("/login",200);
  assert.equal(loginPage.headers.get("x-content-type-options"), "nosniff");
  assert.match(loginPage.headers.get("content-security-policy"), /frame-ancestors 'self'/);
  assert.equal(loginPage.headers.get("referrer-policy"), "no-referrer");
  const html = await loginPage.text();
  assert.doesNotMatch(html, /demo@example\.com|GoalDemo2026!/);
  assert.match(html, /Googleでログイン/);
  assert.match(html, /メールでログイン/);
  assert.match(html, /新規登録/);
  await visit("/", "/login");
  await visit("/goals/new", "/login");
  await visit("/avatar/partner", "/");
  await visit("/coach", "/");
  await visit("/api/ai/coach",401,{message:"test"});
  await visit("/records/album", "/");
  await visit("/records", "/login");
  await visit("/habits", "/login");
  await visit("/api/avatar/generate", 401);
  assert.equal((await (await visit("/api/growth",401)).json()).code, "SESSION_REQUIRED");
  await visit("/api/tasks/record",401,{});
  await visit("/auth/callback?next=https://example.invalid", "/login?error=missing");
  await visit("/auth/callback?error=access_denied", "/login?error=cancelled");
  async function login(expected) {
    await browser.auth.signInWithOAuth({ provider: "google", options: {
      redirectTo: app + "/auth/callback", skipBrowserRedirect: true,
    } });
    const res = await visit("/auth/callback?code=test-only&next=https://example.invalid", expected);
    assert.match(res.headers.get("cache-control"), /no-store/);
  }
  broken = true;
  await login("/login?error=setup");
  broken = false;
  user.app_metadata.provider = "email";
  await login("/onboarding");
  await visit("/onboarding",200);
  await visit("/","/onboarding");
  await visit("/habits","/onboarding");
  await visit("/api/ai/plan",403);
  await visit("/api/ai/coach",403);
  await visit("/api/ai/weekly-report",403);
  await visit("/api/ai/review",403);
  await visit("/api/ai/review/frequency",403);
  assert.equal((await (await visit("/api/growth",403)).json()).code, "ONBOARDING_REQUIRED");
  complete = true;
  await visit("/onboarding","/");
  await visit("/",200);
  await visit("/",200);
  await visit("/habits",200);
  await visit("/records/album?goal=test", "/");
  await visit("/shop", "/");
  await visit("/records",200);
  const wizard = await visit("/goals/new",200);
  assert.doesNotMatch(await wizard.text(), /mock-key|GEMINI_API_KEY|OPENAI_API_KEY/);
  const stats = { minutes:30,difficulty:3,done:1,missed:2,goalMinutes:90,otherMinutes:60 };
  const totals = { done:1, missed:0, activeDays:1 };
  const pair = { week:totals, previous:totals };
  await visit("/avatar/partner", "/");
  await visit("/coach", "/");
  await visit("/api/ai/coach",404,{message:"時間の使い方"});
  /* 審査版で停止中の自由相談
  await visit("/avatar/partner",200);
  await visit("/coach",200);
  const consultation = {message:"時間の使い方",externalProvider:"gemini"};
  await visit("/api/ai/coach",400,{...consultation,memo:"private"});
  const coach = await visit("/api/ai/coach",200,consultation);
  assert.ok(coach.headers.get("cache-control")?.split(",").some(token => token.trim() === "no-store"));
  assert.equal((await coach.json()).source,"local");
  */
  await visit("/api/ai/weekly-report",200,pair);
  await visit("/api/ai/weekly-report",400,{...pair,memo:"private"});
  const review = await (await visit("/api/ai/review",200,stats)).json();
  assert.equal(review.suggestion.minutes,15);
  const frequency = { done:1,missed:2,pattern:{ type:"weekly",count:3 } };
  const advice = await (await visit("/api/ai/review/frequency",200,frequency)).json();
  assert.equal(advice.suggestion.removeDay,null);
  await visit("/api/ai/review/frequency",400,{ ...frequency, title:"private" });
  await visit("/api/ai/review",400,{ ...stats, taskId:"private" });
  assert.equal(account.revision,1);
  const goal = { title: "資格を取る", category: "certification" };
  const questions = await (await visit("/api/ai/questions",200,goal)).json();
  assert.equal(questions.source, "local-fallback");
  assert.equal(questions.questions.length, 4);
  const plan = await (await visit("/api/ai/plan",200,{ ...goal, answers: { daily_time: "週末" } })).json();
  assert.equal(plan.source, "local-fallback");
  assert.equal(plan.tasks[1].frequencyType, "weekly");
  const cleaning = await (await visit("/api/ai/plan",200,{
    title: "部屋を片付けたい", category: "habit", answers: {},
  })).json();
  assert.deepEqual(cleaning.tasks[1].proposedConditionTags, ["roomCleanliness"]);
  assert.ok(cleaning.tasks.every(t => !("conditionTags" in t)));
  const limit = questions.questions.find(q => q.id === "constraint");
  const limited = await (await visit("/api/ai/plan",200,{ ...goal, criterion: "合格する",
    questionLabels: { constraint: limit.question },
    answers: { daily_time: "1日1時間以上", constraint: limit.options[1] } })).json();
  assert.ok(limited.tasks.every(t => t.evaluation.minutes <= 10));
  await visit("/api/ai/plan",400,{ ...goal, answers: {}, exp: 100 });
  assert.equal(account.revision, 1);
  const response = await visit("/api/growth?userId=other",200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const growth = await response.json();
  assert.equal(growth.userId,user.id);
  assert.equal(growth.totalExp,190);
  assert.equal(growth.coins,100);
  assert.ok(!("tasks" in growth || "profile" in growth));
  const endpoint = "/api/tasks/record";
  const command = { revision:1, operationId:"op1", taskId:"walk", key:"once",
    timeZone:"UTC", day:new Date().toISOString().slice(0,10), action:"complete" };
  await visit(endpoint,415,command,{"Content-Type":"text/plain"});
  await visit(endpoint,403,command,{"Sec-Fetch-Site":"cross-site"});
  assert.equal(account.revision,1);
  await visit(endpoint,400,{...command,expReward:500});
  await visit(endpoint,400,{...command,userId:user.id});
  await visit(endpoint,200,command);
  await visit(endpoint,200,command);
  assert.equal(account.revision,2);
  await visit("/api/growth",409);
  assert.equal(account.snapshot.profile.totalExp,250);
  const logId = account.snapshot.taskLogs[0].id;
  await visit(endpoint,409,{...command,operationId:"op2"});
  const undo = {...command,revision:2,operationId:"undo",action:"undo",logId};
  await visit(endpoint,200,undo);
  assert.equal(account.snapshot.profile.totalExp,190);
  const parallel = await Promise.all(["p1","p2"].map(operationId => fetch(app + endpoint, {
    method:"POST", body:JSON.stringify({...command,revision:3,operationId}),
    headers:{"Content-Type":"application/json",cookie:Array.from(jar, ([k,v])=> k+"="+encodeURIComponent(v)).join("; ")},
  })));
  assert.deepEqual(parallel.map(r=>r.status).sort(),[200,409]);
  assert.equal(account.snapshot.profile.totalExp,250);
  assert.equal(account.snapshot.taskLogs.length,1);
  ledger = "conflict";
  await visit(endpoint,409,{...command,revision:4,operationId:"rejected"});
  ledger = "ready";
  assert.equal((await (await visit(endpoint,200,command)).json()).netCoin,126);
  expireSoon = true;
  user.app_metadata.provider = "google";
  await login("/");
  await visit("/",200);
  assert.ok(refreshes > 0);
  assert.equal(logins,3);
  const { error } = await browser.auth.signOut({ scope: "local" });
  assert.equal(error,null);
  await visit("/","/login");
});
