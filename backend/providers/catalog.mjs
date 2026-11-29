// Provider and model metadata only. This module never makes upstream requests.
export function getProviderCatalog(env = process.env) {
  const falConfigured = Boolean(env.FAL_KEY);
  return {
    generationEnabled: false,
    providers: [
      {
        id: "fal",
        name: "fal.ai",
        status: falConfigured ? "credentials-present-generation-disabled" : "not-configured",
        models: [
          {
            id: "fal-ai/flux/schnell",
            name: "FLUX.1 Schnell",
            mediaType: "image",
            task: "text-to-image",
            settings: {
              imageSize: { type: "select", options: ["square", "portrait_4_3", "portrait_16_9", "landscape_4_3", "landscape_16_9"], default: "landscape_16_9" },
              outputs: { type: "number", min: 1, max: 4, integer: true, default: 1 }
            },
            notes: "Fast image model. Pricing must be fetched live before any paid request."
          },
          {
            id: "minimax/h3-max-turbo/text-to-video",
            name: "MiniMax H3 Max Turbo",
            mediaType: "video",
            task: "text-to-video",
            settings: {
              durationSeconds: { type: "number", min: 0.92, max: 15, default: 5 },
              resolution: { type: "select", options: ["480P", "768P", "1080P"], default: "768P" },
              aspectRatio: { type: "select", options: ["16:9", "9:16", "1:1"], default: "16:9" }
            },
            notes: "Video model metadata only; no generation request is enabled."
          }
        ]
      },
      ...["kling", "runway", "luma", "pika", "ideogram", "recraft"].map((id) => ({
        id,
        name: ({ kling: "Kling AI", runway: "Runway", luma: "Luma", pika: "Pika", ideogram: "Ideogram", recraft: "Recraft" })[id],
        status: "planned",
        models: []
      }))
    ]
  };
}
