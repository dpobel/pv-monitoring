import { APIError, Session as LinkyClient } from "linky";
import { Day } from "../../Day";
import { ElectricityConsumption } from "../../ElectricityConsumption";
import { PeakHoursSchedule } from "../../PeakHoursSchedule";
import { Time } from "../../Time";
import { InvalidTimeSlotSameStartAndEnd, TimeSlot } from "../../TimeSlot";
import { Logger } from "../Logger/Logger";
import { ElectricityConsumptionFetcher } from "./ElectricityConsumptionFetcher";

export class FailToFetchElectricityConsumption extends Error {
  public readonly responseMessage: unknown;
  public readonly responseError: unknown;

  constructor(day: Day, error: Error) {
    super(
      `Fail to fetch electricity consumption for ${day}: ${error.message}`,
      { cause: error },
    );
    if (error instanceof APIError) {
      this.responseMessage = error.response.message;
      this.responseError = error.response.error;
    }
  }
}

// the `linky` library types the load curve points without `p` (the interval
// length), but the API does return it, so we refine the type locally.
type LoadCurvePoint = {
  v: string;
  d: string;
  p: "PT15M" | "PT30M";
};

export class MissingLoadCurveValue extends Error {
  constructor(date: string) {
    super(`Missing load curve value at ${date}`);
  }
}

export class BokubLinkyElectricityConsumptionFetcher
  implements ElectricityConsumptionFetcher
{
  constructor(
    private readonly linkyClient: LinkyClient,
    private readonly peakHoursSchedule: PeakHoursSchedule,
    private readonly logger: Logger,
  ) {}

  async fetch(day: Day): Promise<ElectricityConsumption> {
    try {
      const response = await this.linkyClient.getLoadCurve(
        day.YYYYMMDD,
        day.tomorrow.YYYYMMDD,
      );
      this.logger.info(
        `Fetched electricity consumption for ${day}, received`,
        response,
      );
      const points = response.grandeur[0]?.points ?? [];
      for (const point of points) {
        if (point.v === null) {
          throw new MissingLoadCurveValue(point.d);
        }
      }
      return this.computeConsumption(
        (points as LoadCurvePoint[]).sort((measure1, measure2) => {
          return measure1.d.localeCompare(measure2.d);
        }),
      );
    } catch (error) {
      throw new FailToFetchElectricityConsumption(day, error as Error);
    }
  }

  private computeConsumption(points: LoadCurvePoint[]): ElectricityConsumption {
    let totalOffPeak = 0;
    let totalPeak = 0;
    let previousEndTime = new Time(0, 0, 0);
    for (const metering of points) {
      const endTime = this.createTime(metering.d);
      const timeSlot = this.createTimeSlot(
        previousEndTime,
        endTime,
        metering.p,
      );
      if (this.peakHoursSchedule.isInsidePeakHour(timeSlot)) {
        totalPeak += Number(metering.v);
      } else {
        totalOffPeak += Number(metering.v);
      }
      previousEndTime = endTime;
    }
    const divisor = points[0]?.p === "PT15M" ? 4 : 2;
    // each value is a mean of the power consumption during a timeslot so we need to divide by the number of timeslot
    // per hour. Since the beginning of may 2026, intervals are 15 minutes long, previously they were 30 minutes long.
    return new ElectricityConsumption(
      totalOffPeak / divisor,
      totalPeak / divisor,
    );
  }

  private createTimeSlot(
    startTime: Time,
    endTime: Time,
    intervalLength: "PT15M" | "PT30M",
  ) {
    // day light saving time related issue is detected based on the fact that both times are the same and are either
    // 02:00:00, 02:15:00, 02:30:00 or 02:45:00 that could perfectly happen not only on DST change days, but the
    // probability is low enough to ignore it
    try {
      return new TimeSlot(startTime, endTime);
    } catch (error) {
      if (
        error instanceof InvalidTimeSlotSameStartAndEnd &&
        error.isDayLightSavingTime()
      ) {
        return new TimeSlot(
          startTime,
          startTime.addMinutes(intervalLength === "PT30M" ? 30 : 15),
        );
      }
      throw error;
    }
  }

  private createTime(datetime: string) {
    const [_, timeString] = datetime.split(" ");
    if (timeString === "00:00:00") {
      return new Time(23, 59, 59);
    }
    const [hour, minute, second] = timeString.split(":").map(Number);
    return new Time(hour, minute, second);
  }
}
