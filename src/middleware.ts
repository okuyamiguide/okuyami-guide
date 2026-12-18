import { defineMiddleware } from "astro:middleware";
// 本文画像は元サイトの wp-content/uploads を指したまま取り込まれている。
// 実ファイルは public/media/files/ に取り込み済みのため、
// HTML内の絶対URLを自サイト内パスへ書き換える。
export const onRequest = defineMiddleware(async (context, next) => {
	const m = context.url.pathname.match(/^\/(?:posts|pages)\/([^/]+)\/?$/);
	if (m && !context.url.searchParams.has("via")) return context.redirect(`/${m[1]}/`, 301);
	// 元サイトでは目次ページ /saitomap/ はトップ / へ301（トップ自体が目次）
	if (/^\/saitomap\/?$/.test(context.url.pathname)) return context.redirect("/", 301);
	const response = await next();
	const type = response.headers.get("content-type") || "";
	if (!type.includes("text/html")) return response;
	const html = await response.text();
	const rewritten = html
		.replaceAll("https://okuyamiguide.com/wp-content/uploads/", "/media/files/")
		.replaceAll("http://okuyamiguide.com/wp-content/uploads/", "/media/files/");
	return new Response(rewritten, {
		status: response.status,
		headers: response.headers,
	});
});
