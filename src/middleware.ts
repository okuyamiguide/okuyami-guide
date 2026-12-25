import { defineMiddleware } from "astro:middleware";
// 本文画像は元サイトの wp-content/uploads を指したまま取り込まれている。
// 実ファイルは public/media/files/ に取り込み済みのため、
// HTML内の絶対URLを自サイト内パスへ書き換える。
export const onRequest = defineMiddleware(async (context, next) => {
	// 管理画面の下書きプレビューは /posts/<slug>?_preview=<署名トークン> 形式で開く。
	// ここで /<slug>/ へ301するとトークンが落ちて下書き本文が表示されないため、
	// プレビュー時はリダイレクトせずテンプレートをそのまま描画する。
	const isPreview = context.url.searchParams.has("_preview");
	const m = context.url.pathname.match(/^\/(?:posts|pages)\/([^/]+)\/?$/);
	if (m && !isPreview && !context.url.searchParams.has("via")) return context.redirect(`/${m[1]}/`, 301);
	// 元サイトでは目次ページ /saitomap/ はトップ / へ301（トップ自体が目次）
	if (!isPreview && /^\/saitomap\/?$/.test(context.url.pathname)) return context.redirect("/", 301);
	const response = await next();
	const type = response.headers.get("content-type") || "";
	if (!type.includes("text/html")) return response;
	const html = await response.text();
	let rewritten = html
		.replaceAll("https://okuyamiguide.com/wp-content/uploads/", "/media/files/")
		.replaceAll("http://okuyamiguide.com/wp-content/uploads/", "/media/files/");
	// 取り込みで落ちたアフィリエイトリンクのrel属性を元サイトどおり復活させる。
	// あわせて、広告を押してもサイトに戻れるよう新しいタブで開く（2026-12-20 ユーザー希望）。
	// リンク先URLと計測用画像は変更しない。noreferrerは計測に影響しうるため付けない。
	rewritten = rewritten.replace(/<a\b([^>]*?)>/gi, (tag, attrs) => {
		const href = (attrs.match(/href="([^"]*)"/) || [])[1] || "";
		const isRakutenYahoo = /hb\.afl\.rakuten\.co\.jp|yahoo\.jp\//.test(href);
		const isA8 = /px\.a8\.net/.test(href);
		if (!isRakutenYahoo && !isA8) return tag;
		let add = "";
		if (!/\brel=/.test(attrs))
			add += isRakutenYahoo
				? ' rel="nofollow sponsored noopener"'
				: ' rel="nofollow"';
		if (!/\btarget=/.test(attrs)) add += ' target="_blank"';
		return add ? `<a${add}${attrs}>` : tag;
	});
	// 元々マーカーしていた2か所（移行で指定が落ちた分）を、要点ボックスと同じ色で戻す
	rewritten = rewritten
		.replace(
			"<strong>葬儀社だけは、事前に決めておいてください。</strong>",
			'<strong class="marker-original">葬儀社だけは、事前に決めておいてください。</strong>',
		)
		.replace(
			"<strong>「法定相続情報一覧図」はこの書類の束を一枚に集約</strong>",
			'<strong class="marker-original">「法定相続情報一覧図」はこの書類の束を一枚に集約</strong>',
		);
	// 記事タイトルと関連記事の表記から丸数字を外す（2026-12-23 ユーザー希望）。
	// トップページ目次の番号（toc-num）は読む順番として残すため、一時的に退避する。
	const tocNums: string[] = [];
	rewritten = rewritten.replace(
		/(<span class="toc-num">)([^<]*)(<\/span>)/g,
		(_all, open, num, close) => {
			tocNums.push(num);
			return `${open}\u0000${tocNums.length - 1}\u0000${close}`;
		},
	);
	rewritten = rewritten
		.replace(/】[⓪①-⑳㉑-㊿]/g, "】")
		// 段落先頭の「⓪でお伝えしたとおり」のような本文中の番号参照は外さない
		.replace(/>([⓪①-⑳㉑-㊿])(?=[^<でにはをのともへ、。])/g, ">")
		.replace(/「[⓪①-⑳㉑-㊿]/g, "「");
	rewritten = rewritten.replace(
		/(<span class="toc-num">)\u0000(\d+)\u0000(<\/span>)/g,
		(_all, open, i, close) => `${open}${tocNums[Number(i)]}${close}`,
	);
	// コメント欄の英語表示を日本語にする
	rewritten = rewritten
		.replaceAll("No comments yet", "まだコメントはありません")
		.replaceAll(
			'data-labels="{&quot;name&quot;:&quot;Name&quot;,&quot;email&quot;:&quot;Email&quot;,&quot;comment&quot;:&quot;Comment&quot;,&quot;submit&quot;:&quot;Post Comment&quot;,&quot;submitting&quot;:&quot;Submitting...&quot;,&quot;published&quot;:&quot;Comment published&quot;,&quot;pending&quot;:&quot;Comment submitted for review&quot;,&quot;networkError&quot;:&quot;Network error. Please try again.&quot;}"',
			'data-labels="{&quot;name&quot;:&quot;名前&quot;,&quot;email&quot;:&quot;メールアドレス&quot;,&quot;comment&quot;:&quot;コメント&quot;,&quot;submit&quot;:&quot;コメントを送信&quot;,&quot;submitting&quot;:&quot;送信中…&quot;,&quot;published&quot;:&quot;コメントが表示されました&quot;,&quot;pending&quot;:&quot;コメントを受け付けました。承認後に表示されます。&quot;,&quot;networkError&quot;:&quot;通信エラーです。もう一度お試しください。&quot;}"',
		)
		.replace(/(ec-comment-form-field[^>]*><span[^>]*>)Name(<\/span>)/g, "$1名前$2")
		.replace(/(ec-comment-form-field[^>]*><span[^>]*>)Email(<\/span>)/g, "$1メールアドレス$2")
		.replace(/(ec-comment-form-field[^>]*><span[^>]*>)Comment(<\/span>)/g, "$1コメント$2")
		.replace(/(ec-comment-form-submit[^>]*>)Post Comment(<\/button>)/g, "$1コメントを送信$2");
	return new Response(rewritten, {
		status: response.status,
		headers: response.headers,
	});
});
