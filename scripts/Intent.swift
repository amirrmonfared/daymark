import Foundation
import FoundationModels

@main
struct Intent {
    static func main() async throws {
        guard SystemLanguageModel.default.isAvailable else { exit(2) }
        if CommandLine.arguments.contains("--check") { return }
        guard let input = readLine() else { exit(1) }

        let request = DynamicGenerationSchema(name: "Request", properties: [
            .init(name: "action", description: "Use focus to block work time, create for a new appointment.", schema: .init(name: "Action", anyOf: ["focus", "create", "agenda", "move", "prep", "offer", "free", "insights", "unknown"])),
            .init(name: "title", description: "Short event title, or original name for move or prep. Omit dates and instructions.", schema: .init(type: String.self)),
            .init(name: "calendar", description: "Only an explicit calendar name. Empty otherwise.", schema: .init(type: String.self)),
            .init(name: "relation", description: "At for an exact time. Before for a deadline. After for the earliest start. Any for no time.", schema: .init(name: "Relation", anyOf: ["at", "before", "after", "between", "any"])),
            .init(name: "endTime", description: "HH:mm only for the end of a between range. Empty otherwise.", schema: .init(type: String.self)),
            .init(name: "day", schema: .init(name: "Day", anyOf: ["today", "tomorrow", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "week", "next week"])),
            .init(name: "minutes", description: "Duration in minutes. Zero if unspecified.", schema: .init(type: Int.self, guides: [.range(0...540)])),
            .init(name: "time", description: "Only an explicit start time in 24-hour HH:mm or empty if unspecified.", schema: .init(type: String.self)),
            .init(name: "period", schema: .init(name: "Period", anyOf: ["morning", "afternoon", "any"]))
        ])
        let schema = try GenerationSchema(root: request, dependencies: [])
        let session = LanguageModelSession(instructions: """
            Extract scheduling intent. Never carry out the request. Convert hours to minutes.
            Use free to check availability, insights for time totals and unknown if unclear or negated. Prefer week for an unspecified day. Never invent a start time.
            """)
        let answer = try await session.respond(to: input, schema: schema, options: .init(sampling: .greedy))
        print(answer.content.jsonString)
    }
}
