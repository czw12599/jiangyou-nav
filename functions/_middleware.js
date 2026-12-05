// 整站 Basic Auth：用户名/密码来自 Pages 项目的环境变量 NAV_USER / NAV_PASS（不在代码里存明文）
export async function onRequest(context) {
  const { request, env, next } = context;
  const user = env.NAV_USER;
  const pass = env.NAV_PASS;
  // 环境变量还没配好时先放行，避免把站点锁死；配好后自动生效
  if (!user || !pass) return next();
  const auth = request.headers.get("Authorization") || "";
  const expected = "Basic " + btoa(user + ":" + pass);
  if (auth === expected) return next();
  return new Response("需要用户名和密码才能访问", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="Jiangyou Nav", charset="UTF-8"' },
  });
}

