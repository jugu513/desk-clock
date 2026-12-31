use crate::models::{
    normalize_date, truncate_chars, Countdown, WorldClock, MAX_POMO_TASK_CHARS, MAX_WORLD_CLOCKS,
};

/// 时钟 DSL 操作。每行一个操作，例如 `timer 25m`、`world_add "东京" tz="Asia/Tokyo"`。
#[derive(Clone, Debug, PartialEq)]
pub enum ClockOp {
    Mode(String),
    Timer { secs: u32 },
    TimerStart,
    TimerPause,
    TimerReset,
    Pomodoro {
        work: Option<u32>,
        brk: Option<u32>,
        rounds: Option<u32>,
        task: Option<String>,
    },
    PomodoroStart,
    PomodoroPause,
    PomodoroReset,
    PomodoroSkip,
    WorldAdd { label: String, tz: String },
    WorldRemove { name: String },
    WorldClear,
    Countdown { label: String, date: String },
    CountdownOff,
}

#[derive(Clone, Debug, PartialEq)]
struct Token {
    text: String,
    /// 以引号开头的纯位置参数，不按 key=value 拆
    quoted: bool,
}

struct Parsed {
    positionals: Vec<String>,
    kv: Vec<(String, String)>,
}

fn tokenize(line: &str, line_no: usize) -> Result<Vec<Token>, String> {
    let chars: Vec<char> = line.chars().collect();
    let mut tokens = Vec::new();
    let mut i = 0;
    while i < chars.len() {
        while i < chars.len() && chars[i].is_whitespace() {
            i += 1;
        }
        if i >= chars.len() {
            break;
        }
        let mut text = String::new();
        let quoted = chars[i] == '"';
        while i < chars.len() && !chars[i].is_whitespace() {
            let c = chars[i];
            if c == '"' {
                i += 1;
                let mut closed = false;
                while i < chars.len() {
                    let ch = chars[i];
                    if ch == '\\' {
                        i += 1;
                        if i >= chars.len() {
                            return Err(format!("第 {line_no} 行：引号里的转义不完整"));
                        }
                        match chars[i] {
                            '"' => text.push('"'),
                            '\\' => text.push('\\'),
                            'n' => text.push('\n'),
                            't' => text.push('\t'),
                            other => text.push(other),
                        }
                        i += 1;
                    } else if ch == '"' {
                        i += 1;
                        closed = true;
                        break;
                    } else {
                        text.push(ch);
                        i += 1;
                    }
                }
                if !closed {
                    return Err(format!("第 {line_no} 行：引号没有闭合"));
                }
            } else {
                text.push(c);
                i += 1;
            }
        }
        tokens.push(Token { text, quoted });
    }
    Ok(tokens)
}

fn split_tokens(tokens: Vec<Token>, line_no: usize) -> Result<Parsed, String> {
    let mut positionals = Vec::new();
    let mut kv = Vec::new();
    for tok in tokens {
        if !tok.quoted {
            if let Some((k, v)) = tok.text.split_once('=') {
                let key = k.trim();
                if key.is_empty() {
                    return Err(format!("第 {line_no} 行：参数名不能为空"));
                }
                kv.push((key.to_string(), v.to_string()));
                continue;
            }
        }
        positionals.push(tok.text);
    }
    Ok(Parsed { positionals, kv })
}

fn ensure_no_args(p: &Parsed, line_no: usize, op: &str) -> Result<(), String> {
    if !p.positionals.is_empty() || !p.kv.is_empty() {
        return Err(format!("第 {line_no} 行：{op} 不接受参数"));
    }
    Ok(())
}

fn check_kv(p: &Parsed, line_no: usize, op: &str, allowed: &[&str]) -> Result<(), String> {
    for (k, _) in &p.kv {
        if !allowed.contains(&k.as_str()) {
            return Err(format!("第 {line_no} 行：{op} 不认识参数「{k}」"));
        }
    }
    for i in 0..p.kv.len() {
        for j in i + 1..p.kv.len() {
            if p.kv[i].0 == p.kv[j].0 {
                return Err(format!("第 {line_no} 行：{op} 的参数「{}」重复", p.kv[i].0));
            }
        }
    }
    Ok(())
}

fn only_keys(p: &Parsed, line_no: usize, op: &str, allowed: &[&str]) -> Result<(), String> {
    if let Some(first) = p.positionals.first() {
        return Err(format!("第 {line_no} 行：{op} 不需要位置参数「{first}」"));
    }
    check_kv(p, line_no, op, allowed)
}

fn get_kv<'a>(p: &'a Parsed, key: &str) -> Option<&'a str> {
    p.kv.iter().find(|(k, _)| k == key).map(|(_, v)| v.as_str())
}

fn parse_u32_arg(raw: &str, line_no: usize, name: &str, min: u32, max: u32) -> Result<u32, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Err(format!("第 {line_no} 行：{name} 要填整数"));
    }
    let n: u32 = t.parse().map_err(|_| format!("第 {line_no} 行：{name} 要填整数"))?;
    if n < min || n > max {
        return Err(format!("第 {line_no} 行：{name} 要在 {min} 到 {max} 之间"));
    }
    Ok(n)
}

/// 解析时长：支持 90s、25m、1h、1h30m、1h30m10s，范围 1 秒到 23:59:59
pub fn parse_duration(raw: &str) -> Result<u32, String> {
    let s = raw.trim().to_ascii_lowercase();
    if s.is_empty() {
        return Err("时间不能为空".into());
    }
    let mut total: u64 = 0;
    let mut num = String::new();
    let mut seen = [false; 3];
    let mut any = false;
    for ch in s.chars() {
        if ch.is_ascii_digit() {
            num.push(ch);
        } else {
            let unit = match ch {
                'h' => 0,
                'm' => 1,
                's' => 2,
                _ => return Err("时间格式不对，例如 25m、90s、1h30m".into()),
            };
            if num.is_empty() {
                return Err("时间格式不对，例如 25m、90s、1h30m".into());
            }
            if seen[unit] {
                return Err("时间格式不对，同一单位不能重复".into());
            }
            seen[unit] = true;
            let n: u64 = num.parse().map_err(|_| "时间格式不对".to_string())?;
            let mul: u64 = match unit {
                0 => 3600,
                1 => 60,
                _ => 1,
            };
            let part = n.checked_mul(mul).ok_or_else(|| "时间太长".to_string())?;
            total = total.checked_add(part).ok_or_else(|| "时间太长".to_string())?;
            num.clear();
            any = true;
        }
    }
    if !num.is_empty() {
        return Err("时间格式不对，要带单位 h / m / s，例如 25m、90s、1h30m".into());
    }
    if !any {
        return Err("时间格式不对，例如 25m、90s、1h30m".into());
    }
    if total == 0 || total > 23 * 3600 + 59 * 60 + 59 {
        return Err("时间要在 1 秒到 23:59:59 之间".into());
    }
    Ok(total as u32)
}

pub fn human_duration(secs: u32) -> String {
    let h = secs / 3600;
    let m = (secs % 3600) / 60;
    let s = secs % 60;
    let mut parts = Vec::new();
    if h > 0 {
        parts.push(format!("{h} 小时"));
    }
    if m > 0 {
        parts.push(format!("{m} 分钟"));
    }
    if s > 0 {
        parts.push(format!("{s} 秒"));
    }
    if parts.is_empty() {
        "0 秒".into()
    } else {
        parts.join(" ")
    }
}

/// 校验 IANA 时区：非空、长度不超过 64、可含 / 和 _，不能以 / 开头结尾或出现 //
pub fn valid_timezone(tz: &str) -> bool {
    let t = tz.trim();
    if t.is_empty() || t.chars().count() > 64 {
        return false;
    }
    if t.starts_with('/') || t.ends_with('/') || t.contains("//") {
        return false;
    }
    t.chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '/' | '_' | '+' | '-'))
}

/// 解析整份 DSL；出错时带行号和中文说明
pub fn parse_plan(plan: &str) -> Result<Vec<ClockOp>, String> {
    let mut ops = Vec::new();
    for (idx, line) in plan.lines().enumerate() {
        let line_no = idx + 1;
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        let mut tokens = tokenize(trimmed, line_no)?;
        if tokens.is_empty() {
            continue;
        }
        let op_tok = tokens.remove(0);
        if op_tok.quoted || op_tok.text.contains('=') || op_tok.text.is_empty() {
            return Err(format!("第 {line_no} 行：缺少操作名"));
        }
        let op = op_tok.text.trim();
        if !op.chars().all(|c| c.is_ascii_lowercase() || c == '_') {
            return Err(format!("第 {line_no} 行：操作名「{op}」不合法，只能用小写英文"));
        }
        let p = split_tokens(tokens, line_no)?;
        let clock_op = match op {
            "mode" => {
                if !p.kv.is_empty() {
                    return Err(format!("第 {line_no} 行：mode 不需要 key=value 参数"));
                }
                if p.positionals.len() != 1 {
                    return Err(format!("第 {line_no} 行：mode 需要一个模式：clock / timer / pomodoro"));
                }
                let m = p.positionals[0].trim();
                if !matches!(m, "clock" | "timer" | "pomodoro") {
                    return Err(format!(
                        "第 {line_no} 行：不认识的模式「{m}」，可用 clock / timer / pomodoro"
                    ));
                }
                ClockOp::Mode(m.to_string())
            }
            "timer" => {
                if !p.kv.is_empty() {
                    return Err(format!("第 {line_no} 行：timer 不需要 key=value 参数"));
                }
                if p.positionals.len() != 1 {
                    return Err(format!("第 {line_no} 行：timer 需要一个时长，例如 timer 25m"));
                }
                let secs = parse_duration(&p.positionals[0]).map_err(|e| format!("第 {line_no} 行：{e}"))?;
                ClockOp::Timer { secs }
            }
            "timer_start" => {
                ensure_no_args(&p, line_no, "timer_start")?;
                ClockOp::TimerStart
            }
            "timer_pause" => {
                ensure_no_args(&p, line_no, "timer_pause")?;
                ClockOp::TimerPause
            }
            "timer_reset" => {
                ensure_no_args(&p, line_no, "timer_reset")?;
                ClockOp::TimerReset
            }
            "pomodoro" => {
                only_keys(&p, line_no, "pomodoro", &["work", "break", "rounds", "task"])?;
                let work = match get_kv(&p, "work") {
                    Some(v) => Some(parse_u32_arg(v, line_no, "work", 1, 180)?),
                    None => None,
                };
                let brk = match get_kv(&p, "break") {
                    Some(v) => Some(parse_u32_arg(v, line_no, "break", 1, 180)?),
                    None => None,
                };
                let rounds = match get_kv(&p, "rounds") {
                    Some(v) => Some(parse_u32_arg(v, line_no, "rounds", 1, 12)?),
                    None => None,
                };
                let task = match get_kv(&p, "task") {
                    Some(v) => {
                        let t = v.trim();
                        if t.chars().count() > MAX_POMO_TASK_CHARS {
                            return Err(format!(
                                "第 {line_no} 行：任务名最多 {MAX_POMO_TASK_CHARS} 个字"
                            ));
                        }
                        Some(t.to_string())
                    }
                    None => None,
                };
                ClockOp::Pomodoro {
                    work,
                    brk,
                    rounds,
                    task,
                }
            }
            "pomodoro_start" => {
                ensure_no_args(&p, line_no, "pomodoro_start")?;
                ClockOp::PomodoroStart
            }
            "pomodoro_pause" => {
                ensure_no_args(&p, line_no, "pomodoro_pause")?;
                ClockOp::PomodoroPause
            }
            "pomodoro_reset" => {
                ensure_no_args(&p, line_no, "pomodoro_reset")?;
                ClockOp::PomodoroReset
            }
            "pomodoro_skip" => {
                ensure_no_args(&p, line_no, "pomodoro_skip")?;
                ClockOp::PomodoroSkip
            }
            "world_add" => {
                check_kv(&p, line_no, "world_add", &["tz"])?;
                if p.positionals.len() != 1 {
                    return Err(format!(
                        "第 {line_no} 行：world_add 需要显示名，例如 world_add \"东京\" tz=\"Asia/Tokyo\""
                    ));
                }
                let label = p.positionals[0].trim().to_string();
                if label.is_empty() {
                    return Err(format!("第 {line_no} 行：世界时钟显示名不能为空"));
                }
                let Some(tz_raw) = get_kv(&p, "tz") else {
                    return Err(format!("第 {line_no} 行：world_add 缺少 tz 参数"));
                };
                let tz = tz_raw.trim();
                if !valid_timezone(tz) {
                    return Err(format!(
                        "第 {line_no} 行：时区「{tz}」不像 IANA 时区，例如 Asia/Tokyo"
                    ));
                }
                ClockOp::WorldAdd {
                    label,
                    tz: tz.to_string(),
                }
            }
            "world_remove" => {
                if !p.kv.is_empty() {
                    return Err(format!("第 {line_no} 行：world_remove 不需要 key=value 参数"));
                }
                if p.positionals.len() != 1 {
                    return Err(format!("第 {line_no} 行：world_remove 需要显示名或时区"));
                }
                let name = p.positionals[0].trim().to_string();
                if name.is_empty() {
                    return Err(format!("第 {line_no} 行：要移除的世界时钟名称不能为空"));
                }
                ClockOp::WorldRemove { name }
            }
            "world_clear" => {
                ensure_no_args(&p, line_no, "world_clear")?;
                ClockOp::WorldClear
            }
            "countdown" => {
                check_kv(&p, line_no, "countdown", &["date"])?;
                if p.positionals.len() != 1 {
                    return Err(format!(
                        "第 {line_no} 行：countdown 需要名称，例如 countdown \"春节\" date=\"2027-02-06\""
                    ));
                }
                let label = p.positionals[0].trim().to_string();
                if label.is_empty() {
                    return Err(format!("第 {line_no} 行：倒数日名称不能为空"));
                }
                let Some(date_raw) = get_kv(&p, "date") else {
                    return Err(format!("第 {line_no} 行：countdown 缺少 date 参数"));
                };
                let date = normalize_date(date_raw);
                if date.is_empty() {
                    return Err(format!(
                        "第 {line_no} 行：日期「{}」不对，要 YYYY-MM-DD，例如 2027-02-06",
                        date_raw.trim()
                    ));
                }
                ClockOp::Countdown { label, date }
            }
            "countdown_off" => {
                ensure_no_args(&p, line_no, "countdown_off")?;
                ClockOp::CountdownOff
            }
            other => return Err(format!("第 {line_no} 行：不认识的操作「{other}」")),
        };
        ops.push(clock_op);
    }
    Ok(ops)
}

/// 添加或替换世界时钟：同名或同 tz 则替换，最多 8 个
pub fn apply_world_add(clocks: &mut Vec<WorldClock>, label: &str, tz: &str) -> Result<(), String> {
    let label = truncate_chars(label, 24);
    let tz = tz.trim();
    if label.is_empty() {
        return Err("世界时钟显示名不能为空".into());
    }
    if !valid_timezone(tz) {
        return Err(format!("时区「{tz}」不像 IANA 时区，例如 Asia/Tokyo"));
    }
    if let Some(pos) = clocks
        .iter()
        .position(|w| w.label == label || w.tz.eq_ignore_ascii_case(tz))
    {
        clocks[pos] = WorldClock {
            label,
            tz: tz.to_string(),
        };
        return Ok(());
    }
    if clocks.len() >= MAX_WORLD_CLOCKS {
        return Err(format!("最多 {MAX_WORLD_CLOCKS} 个世界时钟"));
    }
    clocks.push(WorldClock {
        label,
        tz: tz.to_string(),
    });
    Ok(())
}

/// 按显示名或时区移除世界时钟
pub fn apply_world_remove(clocks: &mut Vec<WorldClock>, name: &str) -> Result<(), String> {
    let key = name.trim();
    if key.is_empty() {
        return Err("要移除的世界时钟名称不能为空".into());
    }
    let before = clocks.len();
    clocks.retain(|w| w.label != key && !w.tz.eq_ignore_ascii_case(key));
    if clocks.len() == before {
        return Err(format!("找不到世界时钟：{key}"));
    }
    Ok(())
}

/// 设置倒数日并启用
pub fn apply_countdown(cd: &mut Countdown, label: &str, date: &str) -> Result<(), String> {
    let label = truncate_chars(label, 24);
    if label.is_empty() {
        return Err("倒数日名称不能为空".into());
    }
    let date = normalize_date(date);
    if date.is_empty() {
        return Err("日期格式不对，要 YYYY-MM-DD，例如 2027-02-06".into());
    }
    cd.enabled = true;
    cd.label = label;
    cd.date = date;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_all_operations() {
        let plan = r#"
# 切换并设置计时
mode timer
timer 1h30m10s
timer_start
timer_pause
timer_reset
pomodoro work=30 break=10 rounds=3 task="写 周报"
pomodoro_start
pomodoro_pause
pomodoro_reset
pomodoro_skip
world_add "东京" tz="Asia/Tokyo"
world_remove "东京"
world_clear
countdown "春节" date="2027-2-6"
countdown_off
"#;
        let ops = parse_plan(plan).unwrap();
        assert_eq!(
            ops,
            vec![
                ClockOp::Mode("timer".into()),
                ClockOp::Timer { secs: 5410 },
                ClockOp::TimerStart,
                ClockOp::TimerPause,
                ClockOp::TimerReset,
                ClockOp::Pomodoro {
                    work: Some(30),
                    brk: Some(10),
                    rounds: Some(3),
                    task: Some("写 周报".into()),
                },
                ClockOp::PomodoroStart,
                ClockOp::PomodoroPause,
                ClockOp::PomodoroReset,
                ClockOp::PomodoroSkip,
                ClockOp::WorldAdd {
                    label: "东京".into(),
                    tz: "Asia/Tokyo".into(),
                },
                ClockOp::WorldRemove { name: "东京".into() },
                ClockOp::WorldClear,
                ClockOp::Countdown {
                    label: "春节".into(),
                    date: "2027-02-06".into(),
                },
                ClockOp::CountdownOff,
            ]
        );
    }

    #[test]
    fn parse_optional_pomodoro_and_escapes() {
        let ops = parse_plan("pomodoro\npomodoro task=\"a \\\"b\\\" \\\\ c\\n\\td\"\nmode clock\ntimer 90s").unwrap();
        assert_eq!(
            ops[0],
            ClockOp::Pomodoro {
                work: None,
                brk: None,
                rounds: None,
                task: None,
            }
        );
        assert_eq!(
            ops[1],
            ClockOp::Pomodoro {
                work: None,
                brk: None,
                rounds: None,
                task: Some("a \"b\" \\ c\n\td".into()),
            }
        );
        assert_eq!(ops[2], ClockOp::Mode("clock".into()));
        assert_eq!(ops[3], ClockOp::Timer { secs: 90 });
    }

    #[test]
    fn duration_formats_and_limits() {
        assert_eq!(parse_duration("90s").unwrap(), 90);
        assert_eq!(parse_duration("25m").unwrap(), 1500);
        assert_eq!(parse_duration("1h").unwrap(), 3600);
        assert_eq!(parse_duration("1h30m").unwrap(), 5400);
        assert_eq!(parse_duration("1h30m10s").unwrap(), 5410);
        assert_eq!(parse_duration("23h59m59s").unwrap(), 86_399);
        assert!(parse_duration("0s").is_err());
        assert!(parse_duration("24h").is_err());
        assert!(parse_duration("25").is_err());
        assert!(parse_duration("abc").is_err());
        assert!(parse_duration("1h1h").is_err());
        assert_eq!(human_duration(1500), "25 分钟");
        assert_eq!(human_duration(90), "1 分钟 30 秒");
        assert_eq!(human_duration(3661), "1 小时 1 分钟 1 秒");
    }

    #[test]
    fn parse_errors_have_line_numbers_and_chinese() {
        let e = parse_plan("timer 25m\nbogus 1").unwrap_err();
        assert!(e.contains("第 2 行") && e.contains("不认识的操作"), "{e}");
        let e = parse_plan("mode fast").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("不认识的模式"), "{e}");
        let e = parse_plan("timer 0s").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("1 秒到 23:59:59"), "{e}");
        let e = parse_plan("timer 25m extra").unwrap_err();
        assert!(e.contains("第 1 行"), "{e}");
        let e = parse_plan("world_add \"东京\"").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("缺少 tz"), "{e}");
        let e = parse_plan("world_add \"东京\" tz=\"bad tz!\"").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("IANA"), "{e}");
        let e = parse_plan("world_add \"东京\" tz=\"Asia/Tokyo\" extra=1").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("不认识参数"), "{e}");
        let e = parse_plan("countdown \"春节\" date=\"2027-02-30\"").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("YYYY-MM-DD"), "{e}");
        let e = parse_plan("countdown \"春节\"").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("缺少 date"), "{e}");
        let e = parse_plan("pomodoro work=0").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("1 到 180"), "{e}");
        let e = parse_plan("pomodoro rounds=13").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("1 到 12"), "{e}");
        let long_task = format!("pomodoro task=\"{}\"", "字".repeat(41));
        let e = parse_plan(&long_task).unwrap_err();
        assert!(e.contains("最多 40 个字"), "{e}");
        let e = parse_plan("timer_start now").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("不接受参数"), "{e}");
        let e = parse_plan("world_add \"东京\" tz=\"Asia/Tokyo").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("引号没有闭合"), "{e}");
        let e = parse_plan("\"timer\" 25m").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("缺少操作名"), "{e}");
        let e = parse_plan("Timer 25m").unwrap_err();
        assert!(e.contains("第 1 行") && e.contains("操作名"), "{e}");
        let e = parse_plan("pomodoro work=25 work=30").unwrap_err();
        assert!(e.contains("重复"), "{e}");
    }

    #[test]
    fn world_helpers_replace_remove_and_limit() {
        let mut clocks = Vec::new();
        apply_world_add(&mut clocks, "东京", "Asia/Tokyo").unwrap();
        apply_world_add(&mut clocks, "纽约", "America/New_York").unwrap();
        assert_eq!(clocks.len(), 2);
        // 同 tz 替换
        apply_world_add(&mut clocks, "东京都", "Asia/Tokyo").unwrap();
        assert_eq!(clocks.len(), 2);
        assert_eq!(clocks[0].label, "东京都");
        // 同名替换
        apply_world_add(&mut clocks, "纽约", "America/Chicago").unwrap();
        assert_eq!(clocks.len(), 2);
        assert_eq!(clocks[1].tz, "America/Chicago");

        for i in 0..6 {
            apply_world_add(&mut clocks, &format!("城市{i}"), &format!("Zone/City{i}")).unwrap();
        }
        assert_eq!(clocks.len(), MAX_WORLD_CLOCKS);
        assert!(apply_world_add(&mut clocks, "多余", "Zone/Extra").is_err());
        // 已存在时仍可替换
        apply_world_add(&mut clocks, "城市0", "Zone/City0").unwrap();
        assert_eq!(clocks.len(), MAX_WORLD_CLOCKS);

        apply_world_remove(&mut clocks, "Asia/Tokyo").unwrap();
        assert_eq!(clocks.len(), MAX_WORLD_CLOCKS - 1);
        assert!(apply_world_remove(&mut clocks, "不存在").is_err());
    }

    #[test]
    fn countdown_helper_normalizes_and_enables() {
        let mut cd = Countdown::default();
        apply_countdown(&mut cd, "春节", "2027-2-6").unwrap();
        assert!(cd.enabled);
        assert_eq!(cd.label, "春节");
        assert_eq!(cd.date, "2027-02-06");
        assert!(apply_countdown(&mut cd, "坏日期", "2027-02-30").is_err());
        assert!(apply_countdown(&mut cd, "  ", "2027-02-06").is_err());
    }
}
