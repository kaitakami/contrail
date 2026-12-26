const TEXT: Record<string, [subject: string, body: string, ignore: string]> = {
  en: ['{code} is your Contrail code', 'Type this code to sign in. It works for 10 minutes.', "If you didn't ask for it, you can ignore this email."],
  es: ['{code} es tu código de Contrail', 'Escribe este código para entrar. Sirve durante 10 minutos.', 'Si no lo pediste, puedes ignorar este correo.'],
  fr: ['{code} est votre code Contrail', 'Saisissez ce code pour vous connecter. Il est valable 10 minutes.', "Si vous ne l'avez pas demandé, ignorez cet e-mail."],
  de: ['{code} ist dein Contrail-Code', 'Gib diesen Code ein, um dich anzumelden. Er gilt 10 Minuten.', 'Wenn du ihn nicht angefordert hast, ignoriere diese E-Mail.'],
  it: ['{code} è il tuo codice Contrail', 'Scrivi questo codice per accedere. Vale 10 minuti.', "Se non l'hai chiesto, ignora questa email."],
  pt: ['{code} é o seu código do Contrail', 'Digite este código para entrar. Ele vale por 10 minutos.', 'Se você não pediu, ignore este e-mail.'],
  ja: ['Contrailのコードは{code}です', 'このコードを入力してログインしてください。10分間有効です。', '心当たりがない場合は、このメールを無視してください。'],
  ko: ['Contrail 코드는 {code}입니다', '이 코드를 입력해 로그인하세요. 10분 동안 유효합니다.', '요청하지 않았다면 이 메일을 무시하세요.'],
  zh: ['你的 Contrail 验证码是 {code}', '输入此验证码即可登录，10 分钟内有效。', '如果不是你本人请求，请忽略此邮件。'],
}

/** The code comes first in the subject, so it can be read from a notification. */
export function codeMail(code: string, lang: string) {
  const [subject, body, ignore] = TEXT[Object.hasOwn(TEXT, lang) ? lang : 'en']
  return {
    subject: subject.replace('{code}', code),
    text: `${code}\n\n${body}\n${ignore}`,
    html: `<!doctype html><html lang="${Object.hasOwn(TEXT, lang) ? lang : 'en'}"><body style="margin:0;padding:32px 16px;background:#dbeaf6;font-family:-apple-system,'Segoe UI',Roboto,sans-serif;color:#10243f"><div style="max-width:420px;margin:0 auto;padding:36px 28px;border-radius:32px;background:#fff;text-align:center"><p style="margin:0 0 22px;font-size:18px;font-weight:800">Contrail</p><p style="margin:0 0 22px;font-size:40px;font-weight:800;letter-spacing:8px">${code}</p><p style="margin:0 0 10px;font-size:16px;line-height:1.5">${body}</p><p style="margin:0;font-size:14px;line-height:1.5;color:#2f4a68">${ignore}</p></div></body></html>`,
  }
}
