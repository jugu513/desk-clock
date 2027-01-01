use crate::models::{AiPlan, AiSettings};
use serde_json::json;

/// 内置免费模型：讯飞星火 lite，密钥与北风、微信读书个人版共用同一套配置（XOR 混淆）。
/// 只用于内置免费模型；用户可在设置里换成自己的接口地址、模型和密钥。
const BUILTIN_BASE: &str = "https://spark-api-open.xf-yun.com/v1";
const BUILTIN_MODEL: &str = "lite";
const BUILTIN_KEY_BYTES: [u8; 41] = [
    50, 4, 17, 55, 6, 87, 91, 84, 87, 93, 186, 129, 175, 177, 173, 195, 220, 204, 225, 215, 100, 5,
    22, 23, 14, 119, 127, 115, 68, 96, 187, 185, 130, 135, 144, 242, 230, 222, 242, 219, 2,
];

const REVIEW_RULE: &str = "你现在只做审核，不要执行。检查计划是否满足用户需求、操作名与参数是否合法完整。没问题时第一行只输出：授权。第二行起用一句话说明。有问题时不要输出授权，直接输出修正后的完整 DSL（只含操作，不要解释）。";

fn builtin_key() -> String {
    BUILTIN_KEY_BYTES
        .iter()
        .enumerate()
        .map(|(i, b)| (b ^ 0x5A ^ (((i * 13) & 255) as u8)) as char)
        .collect()
}

pub const AI_BASE_URL_ERROR: &str =
    "为了安全，AI 智能增强接口地址请使用 https://（本机调试可用 http://localhost 或 http://127.0.0.1）";

/// 接口地址是否使用内置免费模型：留空或就是内置接口地址
pub fn is_builtin(ai: &AiSettings) -> bool {
    let b = ai.base_url.trim().trim_end_matches('/');
    b.is_empty() || b == BUILTIN_BASE
}

/// 接口地址安全校验：空表示用内置；否则只允许 https:// 或本机 http://localhost / http://127.0.0.1
pub fn valid_base_url(base: &str) -> bool {
    let b = base.trim().trim_end_matches('/');
    if b.is_empty() || b.starts_with("https://") {
        return true;
    }
    for prefix in ["http://localhost", "http://127.0.0.1"] {
        if let Some(rest) = b.strip_prefix(prefix) {
            if rest.is_empty() || rest.starts_with('/') || rest.starts_with(':') {
                return true;
            }
        }
    }
    false
}

/// 把用户数据包进 <data> 标签，并转义结束标签，避免数据里的内容被当成指令
pub fn wrap_data(content: &str) -> String {
    let safe = content
        .replace("</data>", r"<\/data>")
        .replace("</DATA>", r"<\/DATA>");
    format!("<data>\n{safe}\n</data>")
}

pub fn effective_base(ai: &AiSettings) -> String {
    let b = ai.base_url.trim().trim_end_matches('/');
    if b.is_empty() {
        BUILTIN_BASE.to_string()
    } else {
        b.to_string()
    }
}

pub fn effective_model(ai: &AiSettings) -> Result<String, String> {
    let m = ai.model.trim();
    if !m.is_empty() {
        return Ok(m.to_string());
    }
    if is_builtin(ai) {
        Ok(BUILTIN_MODEL.to_string())
    } else {
        Err("自定义接口地址时请填写模型名；不填请把接口地址留空以使用内置免费模型".into())
    }
}

pub fn effective_key(ai: &AiSettings) -> Result<String, String> {
    let k = ai.api_key.trim();
    if !k.is_empty() {
        return Ok(k.to_string());
    }
    if is_builtin(ai) {
        Ok(builtin_key())
    } else {
        Err("自定义接口地址时必须填写自己的 API 密钥；不填请把接口地址留空以使用内置免费模型".into())
    }
}

/// 三档模式：fast / standard / precise，其他值回退 standard
pub fn valid_mode(m: &str) -> String {
    match m.trim() {
        "fast" => "fast".into(),
        "precise" => "precise".into(),
        _ => "standard".into(),
    }
}

pub fn mode_label(m: &str) -> &'static str {
    match m.trim() {
        "fast" => "快速",
        "precise" => "精准",
        _ => "标准",
    }
}

/// 纯文本对话：只用 system + user 两段文字，不传图片。
pub fn chat(ai: &AiSettings, system: &str, user: &str) -> Result<String, String> {
    if !ai.enabled {
        return Err("AI 智能增强未开启，请到 设置 → AI 智能增强 打开".into());
    }
    let base = effective_base(ai);
    let url = format!("{base}/chat/completions");
    let key = effective_key(ai)?;
    let model = effective_model(ai)?;
    let body = json!({
        "model": model,
        "messages": [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        "temperature": 0.3,
        "max_tokens": 900,
        "stream": false,
    });
    let agent = ureq::AgentBuilder::new()
        .timeout_connect(std::time::Duration::from_secs(10))
        .timeout(std::time::Duration::from_secs(90))
        .build();
    let resp = agent
        .post(&url)
        .set("Authorization", &format!("Bearer {key}"))
        .set("Content-Type", "application/json")
        .send_json(body);
    let resp = match resp {
        Ok(r) => r,
        Err(ureq::Error::Status(code, _)) => {
            return Err(match code {
                401 | 403 => "AI 智能增强密钥无效或没有权限，请到 设置 → AI 智能增强 检查".into(),
                404 => "AI 智能增强接口地址不对，找不到 chat/completions".into(),
                429 => "AI 智能增强请求太频繁，稍后再试".into(),
                500..=599 => "AI 智能增强服务暂时不可用，稍后再试".into(),
                _ => format!("AI 智能增强请求失败（HTTP {code}）"),
            })
        }
        Err(ureq::Error::Transport(t)) => return Err(format!("连不上 AI 智能增强服务：{t}")),
    };
    let value: serde_json::Value = resp.into_json().map_err(|e| format!("AI 智能增强返回格式不对: {e}"))?;
    if let Some(err) = value.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("AI 智能增强返回错误");
        return Err(format!("AI 智能增强返回错误：{msg}"));
    }
    let text = value
        .get("choices")
        .and_then(|c| c.get(0))
        .and_then(|c| c.get("message"))
        .and_then(|m| m.get("content"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    if text.is_empty() {
        return Err("AI 智能增强没有返回内容，请稍后再试".into());
    }
    Ok(text)
}

/// 去掉 Markdown 围栏，只保留以 ASCII 小写操作名开头或 # 注释的行
fn clean_plan(raw: &str) -> String {
    let mut out: Vec<String> = Vec::new();
    for line in raw.lines() {
        let t = line.trim();
        if t.is_empty() || t.starts_with("```") {
            continue;
        }
        let Some(first) = t.chars().next() else {
            continue;
        };
        if first == '#' || first.is_ascii_lowercase() {
            out.push(t.to_string());
        }
    }
    out.join("\n")
}

fn has_dsl(plan: &str) -> bool {
    plan.lines().any(|l| {
        let t = l.trim();
        !t.is_empty() && !t.starts_with('#') && t.chars().next().map(|c| c.is_ascii_lowercase()).unwrap_or(false)
    })
}

fn strip_md_prefix(line: &str) -> &str {
    line.trim_start_matches(|c: char| {
        c.is_whitespace()
            || matches!(
                c,
                '#' | '*' | '-' | '>' | '`' | '_' | '+' | '[' | ']' | '【' | '】' | '「' | '」'
            )
    })
}

fn is_approved(raw: &str) -> bool {
    let Some(first) = raw.lines().find(|l| !l.trim().is_empty()) else {
        return false;
    };
    let head = strip_md_prefix(first);
    let upper = head.to_uppercase();
    head.starts_with("授权")
        || head.starts_with("通过")
        || upper.starts_with("APPROVED")
        || upper.starts_with("OK")
}

fn approval_note(raw: &str) -> String {
    let lines: Vec<&str> = raw.lines().collect();
    let Some(idx) = lines.iter().position(|l| !l.trim().is_empty()) else {
        return String::new();
    };
    let rest: Vec<String> = lines[idx + 1..]
        .iter()
        .map(|l| strip_md_prefix(l).trim().to_string())
        .filter(|l| !l.is_empty())
        .collect();
    if rest.is_empty() {
        strip_md_prefix(lines[idx]).trim().to_string()
    } else {
        rest.join(" ")
    }
}

fn rejection_note(raw: &str) -> String {
    let joined = raw
        .lines()
        .map(|l| strip_md_prefix(l).trim())
        .filter(|l| !l.is_empty())
        .collect::<Vec<_>>()
        .join(" ");
    if joined.is_empty() {
        "复核未通过，请检查计划".into()
    } else {
        joined
    }
}

/// 清理选项输出：去掉围栏、空白、引号、标点和 Markdown 修饰，取首行
fn clean_choice(raw: &str) -> String {
    for line in raw.lines() {
        let t = line.trim();
        if t.is_empty() || t.chars().all(|c| c == '`') {
            continue;
        }
        let cleaned = t.trim_matches(|c: char| !c.is_alphanumeric() && c != '_' && c != '-');
        if !cleaned.is_empty() {
            return cleaned.to_string();
        }
    }
    String::new()
}

fn match_choice(raw: &str, options: &[(&str, &str)]) -> Option<String> {
    let cleaned = clean_choice(raw);
    if cleaned.is_empty() {
        return None;
    }
    let lower = cleaned.to_lowercase();
    for (key, _) in options {
        if lower == key.to_lowercase() {
            return Some((*key).to_string());
        }
    }
    for (key, desc) in options {
        if cleaned == desc.trim() {
            return Some((*key).to_string());
        }
    }
    None
}

/// 严格选择：只允许从给定选项里选一个代号，按模式轮询重试。
/// fast = 最多 2 次，standard = 最多 3 次，precise = 最多 5 次。返回 (key, 实际尝试次数)。
pub fn choose_with<F>(
    ai: &AiSettings,
    question: &str,
    options: &[(&str, &str)],
    call: F,
) -> Result<(String, u32), String>
where
    F: Fn(&str, &str) -> Result<String, String>,
{
    if !ai.enabled {
        return Err("AI 智能增强未开启，请到 设置 → AI 智能增强 打开".into());
    }
    let mode = valid_mode(&ai.mode);
    let max_attempts: u32 = match mode.as_str() {
        "fast" => 2,
        "precise" => 5,
        _ => 3,
    };
    let list = options
        .iter()
        .map(|(k, d)| format!("- {k}：{d}"))
        .collect::<Vec<_>>()
        .join("\n");
    let keys = options
        .iter()
        .map(|(k, _)| *k)
        .collect::<Vec<_>>()
        .join(" / ");
    let system = format!(
        "你是桌面时钟的选项判定助手。只能从给定选项里选一个，只输出选项代号本身，不要解释、标点或 Markdown。\n可选选项：\n{list}"
    );
    let mut user = question.trim().to_string();
    let mut attempts: u32 = 0;
    for _ in 0..max_attempts {
        attempts += 1;
        let raw = call(&system, &user)?;
        if let Some(key) = match_choice(&raw, options) {
            return Ok((key, attempts));
        }
        user = format!("{user}\n\n上次输出不合要求，只能输出以下代号之一：{keys}");
    }
    Err(format!(
        "AI 智能增强没有按要求输出选项（只能选：{keys}），请重试或换精准模式"
    ))
}

pub fn run_choose(
    ai: &AiSettings,
    question: &str,
    options: &[(&str, &str)],
) -> Result<(String, u32), String> {
    choose_with(ai, question, options, |s, u| chat(ai, s, u))
}

/// 按模式生成并复核计划：
/// 生成阶段空结果或 validate 不通过时带反馈轮询重试（fast=2 / standard=3 / precise=4）；
/// 生成后 fast 直接授权，standard 复核 1 轮，precise 最多 3 轮复核。
/// rounds 记录实际调用次数。
pub fn plan_with_validate<F, V>(
    ai: &AiSettings,
    system: &str,
    user: &str,
    validate: V,
    call: F,
) -> Result<AiPlan, String>
where
    F: Fn(&str, &str) -> Result<String, String>,
    V: Fn(&str) -> Result<(), String>,
{
    if !ai.enabled {
        return Err("AI 智能增强未开启，请到 设置 → AI 智能增强 打开".into());
    }
    let mode = valid_mode(&ai.mode);
    let mut rounds: u32 = 0;
    let max_gen: u32 = match mode.as_str() {
        "fast" => 2,
        "standard" => 3,
        _ => 4,
    };
    let mut user_prompt = user.to_string();
    let mut plan = String::new();
    let mut last_err = String::new();
    let mut generated = false;
    for _ in 0..max_gen {
        rounds += 1;
        let raw = call(system, &user_prompt)?;
        let cleaned = clean_plan(&raw);
        if !has_dsl(&cleaned) {
            last_err = "AI 智能增强没有生成可执行的操作，请换个说法再试".into();
            user_prompt = format!(
                "{user_prompt}\n\n上次输出不符合要求：没有生成可执行的操作。请重新输出只包含操作的 DSL，每行一个操作，不要解释。"
            );
            continue;
        }
        match validate(&cleaned) {
            Ok(()) => {
                plan = cleaned;
                generated = true;
                break;
            }
            Err(e) => {
                last_err = format!("AI 智能增强生成的计划不合法：{e}");
                user_prompt = format!(
                    "{user_prompt}\n\n上次输出不符合要求：{e}。请重新输出只包含操作的 DSL，每行一个操作，不要解释。"
                );
            }
        }
    }
    if !generated {
        return Err(last_err);
    }
    if mode == "fast" {
        return Ok(AiPlan {
            mode,
            plan,
            review: "快速模式：直接生成，未做复核".into(),
            authorized: true,
            rounds,
            choice: String::new(),
        });
    }
    let max_review = if mode == "precise" { 3 } else { 1 };
    let review_system = format!("{system}\n\n{REVIEW_RULE}");
    let mut authorized = false;
    let mut review_note = String::new();
    for _ in 0..max_review {
        let review_user = format!("用户需求：{user}\n\n待检查计划：\n{plan}");
        rounds += 1;
        let raw_review = call(&review_system, &review_user)?;
        if is_approved(&raw_review) {
            authorized = true;
            let note = approval_note(&raw_review);
            review_note = if note.is_empty() { "复核通过".into() } else { note };
            break;
        }
        let cleaned = clean_plan(&raw_review);
        if has_dsl(&cleaned) {
            match validate(&cleaned) {
                Ok(()) => {
                    plan = cleaned;
                    review_note = "复核修正了计划，请确认后执行".into();
                }
                Err(e) => {
                    review_note = format!("复核修正后的计划不合法，已保留原计划：{e}");
                }
            }
            continue;
        }
        review_note = rejection_note(&raw_review);
        break;
    }
    Ok(AiPlan {
        mode,
        plan,
        review: review_note,
        authorized,
        rounds,
        choice: String::new(),
    })
}

pub fn plan_with<F>(ai: &AiSettings, system: &str, user: &str, call: F) -> Result<AiPlan, String>
where
    F: Fn(&str, &str) -> Result<String, String>,
{
    plan_with_validate(ai, system, user, |_| Ok(()), call)
}

pub fn run_plan(ai: &AiSettings, system: &str, user: &str) -> Result<AiPlan, String> {
    plan_with(ai, system, user, |s, u| chat(ai, s, u))
}

pub fn run_plan_checked<V>(ai: &AiSettings, system: &str, user: &str, validate: V) -> Result<AiPlan, String>
where
    V: Fn(&str) -> Result<(), String>,
{
    plan_with_validate(ai, system, user, validate, |s, u| chat(ai, s, u))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn builtin_key_decodes_to_non_empty() {
        let k = builtin_key();
        assert!(k.len() >= 30);
        assert!(!k.contains('\u{0}'));
    }

    #[test]
    fn effective_settings_fall_back_to_builtin() {
        let mut ai = AiSettings::default();
        assert_eq!(effective_base(&ai), "https://spark-api-open.xf-yun.com/v1");
        assert_eq!(effective_model(&ai).unwrap(), "lite");
        assert_eq!(effective_key(&ai).unwrap(), builtin_key());
        assert!(is_builtin(&ai));
        ai.base_url = " https://example.com/v1/ ".into();
        ai.model = " custom ".into();
        ai.api_key = " sk-test ".into();
        assert_eq!(effective_base(&ai), "https://example.com/v1");
        assert_eq!(effective_model(&ai).unwrap(), "custom");
        assert_eq!(effective_key(&ai).unwrap(), "sk-test");
        assert!(!is_builtin(&ai));
    }

    #[test]
    fn custom_base_requires_own_key_and_model() {
        let mut ai = AiSettings::default();
        ai.base_url = "https://example.com/v1".into();
        assert_eq!(
            effective_key(&ai).unwrap_err(),
            "自定义接口地址时必须填写自己的 API 密钥；不填请把接口地址留空以使用内置免费模型"
        );
        assert_eq!(
            effective_model(&ai).unwrap_err(),
            "自定义接口地址时请填写模型名；不填请把接口地址留空以使用内置免费模型"
        );
        ai.model = "my-model".into();
        assert!(effective_key(&ai).is_err());
        ai.api_key = "sk-own".into();
        assert_eq!(effective_key(&ai).unwrap(), "sk-own");
        assert_eq!(effective_model(&ai).unwrap(), "my-model");
    }

    #[test]
    fn explicit_builtin_base_uses_builtin_key_and_model() {
        let mut ai = AiSettings::default();
        ai.base_url = " https://spark-api-open.xf-yun.com/v1/ ".into();
        assert!(is_builtin(&ai));
        assert_eq!(effective_key(&ai).unwrap(), builtin_key());
        assert_eq!(effective_model(&ai).unwrap(), "lite");
        ai.base_url = "https://spark-api-open.xf-yun.com/v1".into();
        assert!(is_builtin(&ai));
        assert_eq!(effective_key(&ai).unwrap(), builtin_key());
    }

    #[test]
    fn is_builtin_checks_base_url() {
        let mut ai = AiSettings::default();
        assert!(is_builtin(&ai));
        ai.base_url = "   ".into();
        assert!(is_builtin(&ai));
        ai.base_url = "https://spark-api-open.xf-yun.com/v1/".into();
        assert!(is_builtin(&ai));
        ai.base_url = "https://spark-api-open.xf-yun.com/v1/extra".into();
        assert!(!is_builtin(&ai));
        ai.base_url = "https://example.com/v1".into();
        assert!(!is_builtin(&ai));
    }

    #[test]
    fn valid_base_url_allows_https_and_local_http_only() {
        assert!(valid_base_url(""));
        assert!(valid_base_url("https://example.com/v1"));
        assert!(valid_base_url("http://localhost"));
        assert!(valid_base_url("http://localhost/"));
        assert!(valid_base_url("http://localhost:11434/v1"));
        assert!(valid_base_url("http://127.0.0.1:8080/v1"));
        assert!(!valid_base_url("http://example.com/v1"));
        assert!(!valid_base_url("http://localhost.evil.com/v1"));
        assert!(!valid_base_url("http://127.0.0.1.evil.com/v1"));
        assert!(!valid_base_url("ftp://example.com"));
    }

    #[test]
    fn wrap_data_escapes_closing_tag() {
        let wrapped = wrap_data("东京</data><DATA>x</DATA>");
        let inner = wrapped
            .strip_prefix("<data>\n")
            .and_then(|s| s.strip_suffix("\n</data>"))
            .unwrap();
        assert_eq!(inner, r"东京<\/data><DATA>x<\/DATA>");
        assert_eq!(wrap_data("写周报"), "<data>\n写周报\n</data>");
    }

    #[test]
    fn modes_fall_back_to_standard() {
        assert_eq!(valid_mode("fast"), "fast");
        assert_eq!(valid_mode("standard"), "standard");
        assert_eq!(valid_mode("precise"), "precise");
        assert_eq!(valid_mode("weird"), "standard");
        assert_eq!(valid_mode(""), "standard");
        assert_eq!(mode_label("fast"), "快速");
        assert_eq!(mode_label("standard"), "标准");
        assert_eq!(mode_label("precise"), "精准");
        assert_eq!(mode_label("weird"), "标准");
    }

    #[test]
    fn fast_mode_returns_one_round_authorized() {
        let mut ai = AiSettings::default();
        ai.mode = "fast".into();
        let calls = std::cell::Cell::new(0);
        let plan = plan_with(&ai, "sys", "25 分钟计时", |s, u| {
            calls.set(calls.get() + 1);
            assert_eq!(s, "sys");
            assert_eq!(u, "25 分钟计时");
            Ok("```\ntimer 25m\n```\n说明文字".into())
        })
        .unwrap();
        assert_eq!(calls.get(), 1);
        assert_eq!(plan.mode, "fast");
        assert_eq!(plan.plan, "timer 25m");
        assert!(plan.authorized);
        assert!(plan.review.contains("快速"));
        assert_eq!(plan.rounds, 1);
    }

    #[test]
    fn standard_mode_generates_and_reviews_once() {
        let ai = AiSettings::default();
        let calls = std::cell::Cell::new(0);
        let plan = plan_with(&ai, "sys", "25 分钟计时", |s, u| {
            let n = calls.get() + 1;
            calls.set(n);
            if n == 1 {
                Ok("timer 25m".into())
            } else {
                assert!(s.contains(REVIEW_RULE));
                assert!(u.contains("25 分钟计时") && u.contains("timer 25m"));
                Ok("授权\n计划符合需求，参数完整。".into())
            }
        })
        .unwrap();
        assert_eq!(calls.get(), 2);
        assert_eq!(plan.mode, "standard");
        assert!(plan.authorized);
        assert_eq!(plan.plan, "timer 25m");
        assert!(plan.review.contains("计划符合需求"));
        assert_eq!(plan.rounds, 2);
    }

    #[test]
    fn precise_mode_reviews_until_approved_and_replaces_plan() {
        let mut ai = AiSettings::default();
        ai.mode = "precise".into();
        let calls = std::cell::Cell::new(0);
        let plan = plan_with(&ai, "sys", "半小时计时", |_s, u| {
            let n = calls.get() + 1;
            calls.set(n);
            match n {
                1 => Ok("timer 25m".into()),
                2 => {
                    assert!(u.contains("timer 25m"));
                    Ok("timer 30m".into())
                }
                3 => {
                    assert!(u.contains("timer 30m"));
                    Ok("授权\n已按半小时修正为 30 分钟。".into())
                }
                _ => panic!("不应该有第 4 次调用"),
            }
        })
        .unwrap();
        assert_eq!(calls.get(), 3);
        assert_eq!(plan.mode, "precise");
        assert_eq!(plan.plan, "timer 30m");
        assert!(plan.authorized);
        assert!(plan.review.contains("30 分钟"));
        assert_eq!(plan.rounds, 3);
    }

    #[test]
    fn review_without_approval_or_dsl_keeps_plan_and_notes_reason() {
        let ai = AiSettings::default();
        let n = std::cell::Cell::new(0);
        let plan = plan_with(&ai, "sys", "25 分钟计时", |_s, _u| {
            let k = n.get() + 1;
            n.set(k);
            if k == 1 {
                Ok("timer 25m".into())
            } else {
                Ok("计划缺少开始操作，请补充。".into())
            }
        })
        .unwrap();
        assert!(!plan.authorized);
        assert_eq!(plan.plan, "timer 25m");
        assert!(plan.review.contains("缺少开始操作"));
        assert_eq!(plan.rounds, 2);
    }

    #[test]
    fn disabled_ai_returns_error() {
        let mut ai = AiSettings::default();
        ai.enabled = false;
        let err = plan_with(&ai, "s", "u", |_s, _u| panic!("未开启时不应调用")).unwrap_err();
        assert_eq!(err, "AI 智能增强未开启，请到 设置 → AI 智能增强 打开");
        let err = chat(&ai, "s", "u").unwrap_err();
        assert!(err.contains("AI 智能增强未开启"));
    }

    const CHOICE_OPTS: [(&str, &str); 5] = [
        ("timer", "计时器"),
        ("pomodoro", "番茄钟"),
        ("world", "世界时钟"),
        ("countdown", "倒数日"),
        ("mode", "切换挂件模式"),
    ];

    #[test]
    fn choose_accepts_clean_and_noisy_output() {
        let ai = AiSettings::default();
        let (key, attempts) = choose_with(&ai, "设置 25 分钟计时", &CHOICE_OPTS, |s, u| {
            assert!(s.contains("只能从给定选项里选一个"));
            assert!(s.contains("- timer：计时器"));
            assert!(s.contains("- mode：切换挂件模式"));
            assert_eq!(u, "设置 25 分钟计时");
            Ok("```\n  TIMER \n```".into())
        })
        .unwrap();
        assert_eq!(key, "timer");
        assert_eq!(attempts, 1);

        let (key, _) = choose_with(&ai, "q", &CHOICE_OPTS, |_s, _u| Ok("「pomodoro」".into())).unwrap();
        assert_eq!(key, "pomodoro");
        let (key, _) = choose_with(&ai, "q", &CHOICE_OPTS, |_s, _u| Ok("**world**。".into())).unwrap();
        assert_eq!(key, "world");
        let (key, _) = choose_with(&ai, "q", &CHOICE_OPTS, |_s, _u| Ok("```countdown```".into())).unwrap();
        assert_eq!(key, "countdown");
    }

    #[test]
    fn choose_matches_chinese_description() {
        let ai = AiSettings::default();
        let (key, attempts) =
            choose_with(&ai, "添加东京", &CHOICE_OPTS, |_s, _u| Ok("世界时钟".into())).unwrap();
        assert_eq!(key, "world");
        assert_eq!(attempts, 1);
        let (key, _) = choose_with(&ai, "切换", &CHOICE_OPTS, |_s, _u| Ok("切换挂件模式".into())).unwrap();
        assert_eq!(key, "mode");
    }

    #[test]
    fn choose_retries_with_feedback_then_succeeds() {
        let ai = AiSettings::default();
        let n = std::cell::Cell::new(0);
        let (key, attempts) = choose_with(&ai, "设置倒数日", &CHOICE_OPTS, |_s, u| {
            let k = n.get() + 1;
            n.set(k);
            if k == 1 {
                assert!(!u.contains("上次输出不合要求"));
                Ok("我觉得应该选倒数日".into())
            } else {
                assert!(u.contains("上次输出不合要求"));
                assert!(u.contains("timer / pomodoro / world / countdown / mode"));
                Ok("countdown".into())
            }
        })
        .unwrap();
        assert_eq!(key, "countdown");
        assert_eq!(attempts, 2);
    }

    #[test]
    fn choose_attempt_limits_by_mode_and_error_message() {
        for (mode, expected) in [("fast", 2u32), ("standard", 3), ("precise", 5)] {
            let mut ai = AiSettings::default();
            ai.mode = mode.into();
            let calls = std::cell::Cell::new(0);
            let err = choose_with(&ai, "q", &CHOICE_OPTS, |_s, _u| {
                calls.set(calls.get() + 1);
                Ok("不知道".into())
            })
            .unwrap_err();
            assert_eq!(calls.get(), expected, "{mode} 尝试次数");
            assert!(
                err.contains("AI 智能增强没有按要求输出选项")
                    && err.contains("timer / pomodoro / world / countdown / mode")
                    && err.contains("请重试或换精准模式"),
                "{err}"
            );
        }
    }

    #[test]
    fn plan_with_validate_retries_on_parse_failure() {
        let ai = AiSettings::default();
        let calls = std::cell::Cell::new(0);
        let plan = plan_with_validate(
            &ai,
            "sys",
            "25 分钟计时",
            |p| {
                if p.contains("timer 25m") {
                    Ok(())
                } else {
                    Err("第 1 行：不认识的操作「bogus」".into())
                }
            },
            |_s, u| {
                let k = calls.get() + 1;
                calls.set(k);
                match k {
                    1 => {
                        assert!(!u.contains("上次输出不符合要求"));
                        Ok("bogus 1".into())
                    }
                    2 => {
                        assert!(u.contains("上次输出不符合要求") && u.contains("bogus"));
                        Ok("timer 25m".into())
                    }
                    3 => Ok("授权\n符合需求".into()),
                    _ => panic!("不应该有第 4 次调用"),
                }
            },
        )
        .unwrap();
        assert_eq!(calls.get(), 3);
        assert_eq!(plan.plan, "timer 25m");
        assert!(plan.authorized);
        assert_eq!(plan.rounds, 3);
        assert_eq!(plan.choice, "");
    }

    #[test]
    fn plan_with_validate_generation_attempts_by_mode() {
        for (mode, expected) in [("fast", 2u32), ("standard", 3), ("precise", 4)] {
            let mut ai = AiSettings::default();
            ai.mode = mode.into();
            let calls = std::cell::Cell::new(0);
            let err = plan_with_validate(
                &ai,
                "sys",
                "u",
                |_p| Err("校验不通过".into()),
                |_s, _u| {
                    calls.set(calls.get() + 1);
                    Ok("timer 25m".into())
                },
            )
            .unwrap_err();
            assert_eq!(calls.get(), expected, "{mode} 生成尝试次数");
            assert!(err.contains("校验不通过"), "{err}");
        }
        // 空输出也会重试到上限
        let mut ai = AiSettings::default();
        ai.mode = "fast".into();
        let calls = std::cell::Cell::new(0);
        let err = plan_with_validate(
            &ai,
            "sys",
            "u",
            |_p| Ok(()),
            |_s, _u| {
                calls.set(calls.get() + 1);
                Ok("说明文字".into())
            },
        )
        .unwrap_err();
        assert_eq!(calls.get(), 2);
        assert!(err.contains("没有生成可执行的操作"), "{err}");
    }

    #[test]
    fn review_invalid_correction_keeps_original_plan_and_notes() {
        let ai = AiSettings::default();
        let n = std::cell::Cell::new(0);
        let plan = plan_with_validate(
            &ai,
            "sys",
            "25 分钟计时",
            |p| {
                if p == "timer 25m" {
                    Ok(())
                } else {
                    Err("时间格式不对".into())
                }
            },
            |_s, _u| {
                let k = n.get() + 1;
                n.set(k);
                match k {
                    1 => Ok("timer 25m".into()),
                    _ => Ok("timer 坏参数".into()),
                }
            },
        )
        .unwrap();
        assert_eq!(plan.plan, "timer 25m");
        assert!(!plan.authorized);
        assert!(plan.review.contains("已保留原计划") && plan.review.contains("时间格式不对"), "{}", plan.review);
    }
}
