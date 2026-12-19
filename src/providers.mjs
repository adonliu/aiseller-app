// Standard, pay-as-you-go APIs. desktop/core.cjs appends /chat/completions.
export const providers = [
  {
    id: "openai",
    name: "OpenAI",
    url: "https://api.openai.com/v1",
    model: "gpt-6.1-terra",
    keyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "deepseek",
    name: "DeepSeek",
    url: "https://api.deepseek.com",
    model: "deepseek-flash",
    keyUrl: "https://platform.deepseek.com/api_keys",
  },
  {
    id: "qwen",
    name: "通义千问（北京）",
    url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    model: "qwen-plus",
    keyUrl:
      "https://bailian.console.aliyun.com/cn-beijing/model/settings/api-key",
  },
  {
    id: "glm",
    name: "智谱 GLM",
    url: "https://open.bigmodel.cn/api/paas/v4",
    model: "glm-5.4",
    keyUrl: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
  },
  {
    id: "kimi",
    name: "Kimi",
    url: "https://api.moonshot.cn/v1",
    model: "kimi-k3.1-pro",
    keyUrl: "https://platform.kimi.com/console/projects/api-keys",
  },
  {
    id: "gemini",
    name: "Google Gemini",
    url: "https://generativelanguage.googleapis.com/v1beta/openai",
    model: "gemini-3.8-flash",
    keyUrl: "https://aistudio.google.com/apikey",
  },
];
